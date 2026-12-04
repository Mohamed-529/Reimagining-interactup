import { type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import type { AuthLoginRequest, AuthRegisterRequest } from '../../types/passport';

export type AuthModalMode = 'register' | 'login';

interface AuthModalProps {
  readonly isOpen: boolean;
  readonly initialMode: AuthModalMode;
  readonly authBusy: boolean;
  readonly authError: string | null;
  readonly onClose: () => void;
  readonly onRegister: (payload: AuthRegisterRequest) => Promise<boolean>;
  readonly onLogin: (payload: AuthLoginRequest) => Promise<boolean>;
}

export function AuthModal({
  isOpen,
  initialMode,
  authBusy,
  authError,
  onClose,
  onRegister,
  onLogin,
}: AuthModalProps): ReactNode {
  const [authMode, setAuthMode] = useState<AuthModalMode>(initialMode);
  const [displayAlias, setDisplayAlias] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAuthMode(initialMode);
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => {
      if (firstInputRef.current !== null) {
        firstInputRef.current.focus();
      } else {
        closeButtonRef.current?.focus();
      }
    }, 20);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (authMode === 'register') {
      void onRegister({
        display_alias: displayAlias.trim(),
        email: email.trim(),
        password,
      }).then((succeeded) => {
        if (succeeded) {
          setPassword('');
          onClose();
        }
      });
    } else {
      void onLogin({
        email: email.trim(),
        password,
      }).then((succeeded) => {
        if (succeeded) {
          setPassword('');
          onClose();
        }
      });
    }
  };

  return (
    <div
      className="auth-modal-backdrop"
      role="presentation"
      data-testid="auth-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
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
              {authMode === 'register'
                ? 'Start your verified speaking record'
                : 'Welcome back to your Studio'}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="auth-modal-close"
            aria-label="Close authentication modal"
            data-testid="auth-modal-close"
            onClick={onClose}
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
            onClick={() => {
              setAuthMode('register');
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            className={`auth-mode-btn${authMode === 'login' ? ' auth-mode-btn-active' : ''}`}
            data-testid="auth-mode-login"
            aria-pressed={authMode === 'login'}
            onClick={() => {
              setAuthMode('login');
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
              ref={authMode === 'login' ? firstInputRef : undefined}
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
              type="password"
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
          </div>

          <p className="auth-bar-hint">
            Begin at a clean 0-day streak. Every speaking badge is earned through live evidence—and
            your practice coaching notes stay sealed in your private vault.
          </p>

          {authError !== null && (
            <p className="auth-error-text" role="alert" data-testid="auth-error-message">
              {authError}
            </p>
          )}

          <div className="auth-modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={authBusy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              data-testid="auth-submit-button"
              disabled={authBusy}
            >
              {authBusy
                ? 'Authenticating...'
                : authMode === 'register'
                  ? 'Create Free Account'
                  : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
