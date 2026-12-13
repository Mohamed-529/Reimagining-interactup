"""Public programme content and minimal intake contracts."""

from datetime import UTC, date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Goal = Literal[
    "Communication", "Leadership", "Industry", "Entrepreneurship", "Competitions", "Community"
]
Publication = Literal["draft", "published", "expired"]
Stage = Literal["submitted", "reviewing", "contacted", "accepted", "declined", "closed"]
Slug = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", min_length=2, max_length=70)]
Short = Annotated[str, Field(min_length=2, max_length=120)]
Note = Annotated[str, Field(min_length=10, max_length=1200)]


class Input(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)


class Programme(Input):
    slug: Slug
    title: Short
    goal: Goal
    audience: Literal["Students", "Founders", "Professionals", "Everyone"]
    format: Short
    location: Short
    summary: Note
    eligibility: Annotated[str, Field(min_length=5, max_length=360)]
    deadline: str | None = Field(default=None, max_length=10)
    status: Publication
    intake: Literal["interest", "application", "information"]
    version: int = Field(ge=0, le=2147483647)

    @field_validator("deadline")
    @classmethod
    def valid_day(cls, value: str | None) -> str | None:
        if value is not None and date.fromisoformat(value).isoformat() != value:
            raise ValueError("Use YYYY-MM-DD for the deadline.")
        return value

    @model_validator(mode="after")
    def valid_publication(self) -> Self:
        if self.intake == "application" and not self.deadline:
            raise ValueError("Applications require a deadline.")
        if self.status == "published" and self.deadline and self.deadline < today():
            raise ValueError("Set a current or future deadline before publishing.")
        return self


def today() -> str:
    return datetime.now(UTC).date().isoformat()


class Intake(Input):
    consent: bool
    website: str = Field(default="", max_length=0)

    @field_validator("consent")
    @classmethod
    def agreed(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Consent is required.")
        return value


class Application(Intake):
    motivation: Note
    version: int = Field(ge=1, le=2147483647)


class Brief(Input):
    organisation_type: Literal["College", "Company", "Brand"]
    organisation: Short
    objective: Literal["Build skills", "Engage a campus", "Test an idea", "Find talent"]
    pathway: Literal["Campus chapter", "Workshop", "Live project", "Competition", "Research"]
    audience: Short
    region: Short
    requirements: Note
    contact: Short
    email: str = Field(
        max_length=254, pattern=r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}$"
    )


class Decision(Input):
    status: Stage


Kind = Literal["application", "enquiry"]
Reference = Annotated[str, Field(pattern="^IU-[AE]-[0-9A-F]{16}$")]


class Enquiry(Brief, Intake):
    pass


class Outcome(Input):
    reference: Reference
    status: Stage


class Receipt(Outcome):
    created_at: str


class Change(Decision):
    at: str


class Audit(Change):
    actor: str | None = None


class Journey(Receipt):
    title: Short
    slug: Slug
    intake: Literal["interest", "application"]
    history: list[Change]


class Case(Receipt):
    history: list[Audit]
    consent_at: str
    actions: list[Stage] = Field(default_factory=list)


class EnquiryCase(Case, Brief):
    kind: Literal["enquiry"] = "enquiry"


class StudentCase(Case):
    kind: Literal["application"] = "application"
    alias: str
    motivation: Note
    title: Short
    slug: Slug
    intake: Literal["interest", "application"]
    version: int


Record = EnquiryCase | StudentCase


class Problem(Input):
    code: str
    detail: str
    hint: str


class NetworkError(Exception):
    def __init__(self, status: int, code: str, detail: str, hint: str):
        super().__init__(code)
        self.status = status
        self.problem = Problem(code=code, detail=detail, hint=hint)
