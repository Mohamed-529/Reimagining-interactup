"""Authentication & server-side session lifecycle routes (/api/v1/auth/*)."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.core.auth import (
    AuthenticatedUser,
    clear_auth_cookies,
    create_and_attach_session,
    get_current_user,
    hash_password,
    hash_session_token,
    password_needs_rehash,
    verify_csrf,
    verify_dummy_password,
    verify_password,
)
from app.core.config import Settings, get_settings
from app.core.security import limiter
from app.db.mongodb import (
    DEFAULT_INDEPENDENT_COLLEGE_ID,
    UserAlreadyExistsError,
    mongo_manager,
)
from app.schemas.auth import (
    AuthLoginRequest,
    AuthLogoutResponse,
    AuthRegisterRequest,
    AuthSessionBootstrapResponse,
    AuthSessionResponse,
    AuthUserResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _resolve_settings(request: Request) -> Settings:
    return getattr(request.app.state, "settings", None) or get_settings()


def _to_user_response(user_doc: dict[str, object]) -> AuthUserResponse:
    college_raw = user_doc.get("college_id")
    student_raw = user_doc.get("student_id")
    return AuthUserResponse(
        user_id=str(user_doc["user_id"]),
        email=str(user_doc["email"]),
        display_alias=str(user_doc["display_alias"]),
        role=user_doc["role"],  # type: ignore[arg-type]
        college_id=str(college_raw) if college_raw is not None else None,
        student_id=str(student_raw) if student_raw is not None else None,
        created_at=str(user_doc.get("created_at", "")),
    )


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().auth_register_rate_limit)
async def register_student(
    request: Request,
    payload: AuthRegisterRequest,
    response: Response,
) -> AuthSessionResponse:
    """Register a new student account with Argon2id hashing and clean 0-state onboarding."""
    settings = _resolve_settings(request)
    if payload.college_slug is not None:
        college = await mongo_manager.get_college_by_slug(payload.college_slug)
        if college is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="College workspace not found.",
            )
        resolved_college_id = str(college["college_id"])
    else:
        resolved_college_id = DEFAULT_INDEPENDENT_COLLEGE_ID

    user_id = f"usr_{secrets.token_urlsafe(12)}"
    student_id = f"stu_{secrets.token_urlsafe(12)}"
    password_hash = hash_password(payload.password)

    try:
        user_doc = await mongo_manager.create_user(
            user_id=user_id,
            email=payload.email,
            display_alias=payload.display_alias,
            password_hash=password_hash,
            role="student",
            college_id=resolved_college_id,
            student_id=student_id,
        )
    except UserAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    # Provision clean zero-achievement student profile linked to the registered account
    try:
        await mongo_manager.create_student_profile(
            student_id=student_id,
            display_alias=payload.display_alias,
            private_email=payload.email,
            college_id=resolved_college_id,
        )
    except Exception:
        await mongo_manager.delete_user_by_id(user_id)
        raise

    csrf_token, expires_at = await create_and_attach_session(
        response=response,
        user_doc=user_doc,
        settings=settings,
    )
    return AuthSessionResponse(
        user=_to_user_response(user_doc),
        csrf_token=csrf_token,
        expires_at=expires_at,
    )


@router.post("/login", response_model=AuthSessionResponse)
@limiter.limit(lambda: get_settings().auth_login_rate_limit)
async def login_user(
    request: Request,
    payload: AuthLoginRequest,
    response: Response,
) -> AuthSessionResponse:
    """Authenticate an existing account and issue a fresh hashed server-side session."""
    settings = _resolve_settings(request)
    user_doc = await mongo_manager.get_user_by_email(payload.email)

    if user_doc is None:
        verify_dummy_password(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    stored_hash = str(user_doc.get("password_hash", ""))
    if not verify_password(payload.password, stored_hash) or user_doc.get("status") != "active":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if password_needs_rehash(stored_hash):
        await mongo_manager.update_user_password_hash(
            user_id=str(user_doc["user_id"]),
            password_hash=hash_password(payload.password),
        )

    csrf_token, expires_at = await create_and_attach_session(
        response=response,
        user_doc=user_doc,
        settings=settings,
    )
    return AuthSessionResponse(
        user=_to_user_response(user_doc),
        csrf_token=csrf_token,
        expires_at=expires_at,
    )


@router.get("/session", response_model=AuthSessionBootstrapResponse)
async def get_session_bootstrap(request: Request) -> AuthSessionBootstrapResponse:
    """Safely hydrate an active session & matching CSRF token on reload without 401 noise."""
    settings = _resolve_settings(request)
    try:
        current_user = await get_current_user(request)
    except HTTPException:
        return AuthSessionBootstrapResponse(authenticated=False)

    cookie_csrf = request.cookies.get(settings.csrf_cookie_name)
    valid_csrf: str | None = None
    if cookie_csrf:
        computed = hash_session_token(cookie_csrf, settings)
        if secrets.compare_digest(computed, current_user.csrf_token_hash):
            valid_csrf = cookie_csrf

    return AuthSessionBootstrapResponse(
        authenticated=True,
        user=AuthUserResponse(
            user_id=current_user.user_id,
            email=current_user.email,
            display_alias=current_user.display_alias,
            role=current_user.role,
            college_id=current_user.college_id,
            student_id=current_user.student_id,
            created_at=current_user.created_at,
        ),
        csrf_token=valid_csrf,
    )


@router.get("/me", response_model=AuthUserResponse)
async def get_authenticated_me(
    current_user: AuthenticatedUser = Depends(get_current_user),  # noqa: B008
) -> AuthUserResponse:
    """Return the authenticated principal derived strictly from the active server-side session."""
    return AuthUserResponse(
        user_id=current_user.user_id,
        email=current_user.email,
        display_alias=current_user.display_alias,
        role=current_user.role,
        college_id=current_user.college_id,
        student_id=current_user.student_id,
        created_at=current_user.created_at,
    )


@router.post("/logout", response_model=AuthLogoutResponse)
async def logout_current_session(
    request: Request,
    response: Response,
    current_user: AuthenticatedUser = Depends(verify_csrf),  # noqa: B008
) -> AuthLogoutResponse:
    """Revoke the current server-side session and clear authentication cookies."""
    settings = _resolve_settings(request)
    await mongo_manager.revoke_auth_session_by_token_hash(current_user.token_hash)
    clear_auth_cookies(response, settings)
    return AuthLogoutResponse(logged_out=True)


@router.post("/logout-all", response_model=AuthLogoutResponse)
async def logout_all_sessions(
    request: Request,
    response: Response,
    current_user: AuthenticatedUser = Depends(verify_csrf),  # noqa: B008
) -> AuthLogoutResponse:
    """Revoke every active server-side session belonging to the authenticated user."""
    settings = _resolve_settings(request)
    await mongo_manager.revoke_all_user_sessions(current_user.user_id)
    clear_auth_cookies(response, settings)
    return AuthLogoutResponse(logged_out=True)
