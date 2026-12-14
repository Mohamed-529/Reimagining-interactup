import { type SyntheticEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { trapDialogFocus } from '../../lib/focusTrap';
import type { AuthLoginRequest, AuthRegisterRequest } from '../../types/passport';

export type AuthModalMode = 'register' | 'login';

interface AuthModalProps {
  readonly isOpen: boolean;
  readonly initialMode: AuthModalMode;
  readonly authBusy: boolean;
  readonly authError: string | null;
  readonly onClose: () => void;
  readonly onClearError: () => void;
  readonly onRegister: (payload: AuthRegisterRequest) => Promise<boolean>;
  readonly onLogin: (payload: AuthLoginRequest) => Promise<boolean>;
}

export function AuthModal(props: AuthModalProps) {
  if (!props.isOpen) {
    return null;
  }
  return <AuthModalDialog {...props} />;
}

function AuthModalDialog({
  initialMode,
  authBusy,
  authError,
  onClose,
  onClearError,
  onRegister,
  onLogin,
}: AuthModalProps) {
  const [authMode, setAuthMode] = useState<AuthModalMode>(initialMode);
  const [displayAlias, setDisplayAlias] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [visible, reveal] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  const handleSafeClose = useCallback((): void => {
    if (authBusy) {
      return;
    }
    setDisplayAlias('');
    setEmail('');
    setPassword('');
    reveal(false);
    onClearError();
    onClose();
  }, [authBusy, onClearError, onClose]);

  const safeCloseRef = useRef<() => void>(handleSafeClose);
  useEffect(() => {
    safeCloseRef.current = handleSafeClose;
  }, [handleSafeClose]);

  const handleSwitchMode = (nextMode: AuthModalMode): void => {
    if (authBusy || nextMode === authMode) {
      return;
    }
    setAuthMode(nextMode);
    setPassword('');
    reveal(false);
    onClearError();
  };

  useEffect(() => {
    setAuthMode(initialMode);
  }, [initialMode]);

  useLayoutEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (firstInputRef.current !== null) {
      firstInputRef.current.focus();
    } else {
      closeButtonRef.current?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        safeCloseRef.current();
        return;
      }
      trapDialogFocus(dialogRef.current, event);
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocus !== null && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (authMode === 'register') {
      void onRegister({
        display_alias: displayAlias.trim(),
        email: email.trim(),
        password,
      }).then((succeeded) => {
        if (succeeded) {
          setDisplayAlias('');
          setEmail('');
          setPassword('');
          reveal(false);
          onClose();
        }
      });
    } else {
      void onLogin({
        email: email.trim(),
        password,
      }).then((succeeded) => {
        if (succeeded) {
          setDisplayAlias('');
          setEmail('');
          setPassword('');
          reveal(false);
          onClose();
        }
      });
    }
  };

  const submitLabel = authMode === 'register' ? 'Create Free Account' : 'Sign In';
  return (
    <div
      className="auth-modal-backdrop"
      role="presentation"
      data-testid="auth-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleSafeClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="auth-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        data-testid="auth-modal"
      >
        <div className="auth-modal-top">
          <div>
            <span className="auth-modal-kicker">InteractUp Account</span>
            <h2 id="auth-modal-title" className="auth-modal-title">
              {authMode === 'register' ? 'Create your InteractUp account' : 'Welcome back to InteractUp'}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="auth-modal-close"
            aria-label="Close authentication modal"
            data-testid="auth-modal-close"
            disabled={authBusy}
            onClick={handleSafeClose}
          >
            &times;
          </button>
        </div>

        <div className="auth-modal-mode-row" role="group" aria-label="Account mode">
          <button
            type="button"
            className={`auth-mode-btn${authMode === 'register' ? ' auth-mode-btn-active' : ''}`}
            data-testid="auth-mode-register"
            aria-pressed={authMode === 'register'}
            disabled={authBusy}
            onClick={() => {
              handleSwitchMode('register');
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            className={`auth-mode-btn${authMode === 'login' ? ' auth-mode-btn-active' : ''}`}
            data-testid="auth-mode-login"
            aria-pressed={authMode === 'login'}
            disabled={authBusy}
            onClick={() => {
              handleSwitchMode('login');
            }}
          >
            Sign In
          </button>
        </div>

        <form
          className="auth-modal-form"
          data-testid="hero-auth-form"
          aria-label="Student account sign in or registration"
          onSubmit={handleSubmit}
        >
          {authMode === 'register' && (
            <div className="identity-field">
              <label htmlFor="auth-alias-input" className="identity-label">
                Full Name
              </label>
              <input
                ref={firstInputRef}
                id="auth-alias-input"
                type="text"
                className="identity-input"
                data-testid="auth-alias-input"
                value={displayAlias}
                minLength={2}
                maxLength={64}
                required
                placeholder="e.g. Rohan Verma"
                onChange={(event) => {
                  setDisplayAlias(event.target.value);
                }}
              />
            </div>
          )}

          <div className="identity-field">
            <label htmlFor="auth-email-input" className="identity-label">
              Email
            </label>
            <input
              ref={authMode === 'login' ? firstInputRef : null}
              id="auth-email-input"
              type="email"
              className="identity-input"
              data-testid="auth-email-input"
              value={email}
              required
              autoComplete="email"
              placeholder="you@campus.edu"
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
          </div>

          <div className="identity-field">
            <label htmlFor="auth-password-input" className="identity-label">
              Password (12+ chars)
            </label>
            <input
              id="auth-password-input"
              type={visible ? 'text' : 'password'}
              className="identity-input"
              data-testid="auth-password-input"
              value={password}
              minLength={authMode === 'register' ? 12 : 1}
              maxLength={128}
              required
              autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
              placeholder="Min. 12 characters"
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            <button
              type="button"
              className="reveal-password"
              aria-pressed={visible}
              onClick={() => {
                reveal(!visible);
              }}
            >
              {visible ? 'Hide password' : 'Show password'}
            </button>
          </div>

          <p className="auth-bar-hint">
            Track applications in My Journey and keep your speaking practice private.
          </p>

          {authError !== null && (
            <p className="auth-error-text" role="alert" data-testid="auth-error-message">
              {authError}
            </p>
          )}

          <div className="auth-modal-actions">
            <button type="button" className="btn btn-secondary" disabled={authBusy} onClick={handleSafeClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              data-testid="auth-submit-button"
              disabled={authBusy}
            >
              {authBusy ? 'Authenticating...' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
