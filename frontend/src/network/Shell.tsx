import { useRef, useState } from 'react';
import type { Member } from './types';
import { Icon } from './UI';

const links = [
  ['/explore', 'Explore'],
  ['/ecosystem', 'Ecosystem'],
  ['/impact', 'Community'],
  ['/partners', 'Partners'],
  ['/studio', 'Studio'],
] as const;
function Brand() {
  return (
    <a href="/" className="brand" aria-label="InteractUp home">
      <img width="40" height="40" alt="" src="/mark.svg" />
      InteractUp
    </a>
  );
}
interface Props {
  member: Member;
  logout: () => void;
  busy: boolean;
}
function Account({ member: { checking, user, signIn }, logout, busy }: Props) {
  if (checking) return <span aria-label="Checking account" className="account-placeholder" />;
  if (!user)
    return (
      <>
        <button
          className="signin"
          data-testid="header-signin-btn"
          onClick={() => {
            signIn('login');
          }}
        >
          Sign in <Icon name="up" size={17} />
        </button>
        {location.pathname.startsWith('/studio') && (
          <button
            className="action register"
            data-testid="header-start-free-btn"
            onClick={() => {
              signIn('register');
            }}
          >
            Start free
          </button>
        )}
      </>
    );
  return (
    <div className="account" data-testid="hero-signed-in-bar">
      <a
        className="alias"
        data-testid="signed-in-alias"
        href={
          user.role === 'platform_admin'
            ? '/admin'
            : user.role === 'student'
              ? '/account/applications'
              : '/workspace'
        }
      >
        {user.display_alias}
      </a>
      <button className="link" disabled={busy} data-testid="auth-logout-button" onClick={logout}>
        {busy ? 'Leaving…' : 'Sign out'}
      </button>
    </div>
  );
}
export function Header(props: Props) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="mast"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false);
          menu.current?.focus();
        }
      }}
    >
      <div className="wrap top">
        <Brand />
        <button
          ref={menu}
          type="button"
          className="menu"
          aria-expanded={open}
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          aria-controls="destinations"
          onClick={() => {
            setOpen(!open);
          }}
        >
          <Icon name={open ? 'close' : 'menu'} />
        </button>
        <nav id="destinations" data-open={open} aria-label="Primary">
          {links.map(([href, label]) => (
            <a
              key={href}
              data-testid={href === '/studio' ? 'nav-studio-link' : undefined}
              aria-current={location.pathname.startsWith(href) ? 'page' : undefined}
              href={href}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="accounts">
          <Account {...props} />
        </div>
      </div>
    </header>
  );
}
export function Footer({ member }: { member: Member }) {
  return (
    <footer className="base">
      <div className="wrap foot">
        <Brand />
        <nav aria-label="Member tools">
          {member.user?.role === 'student' && <a href="/account/applications">My Journey</a>}
          <a href="/verify">Verify a credential</a>
          {member.user?.role === 'platform_admin' && <a href="/admin">Administration</a>}
          {member.user && <a href="/workspace">Workspace</a>}
        </nav>
        <small>InteractUp NEXUS concept · AI-generated student illustration</small>
        <a href="https://www.interactup.in/">
          Official website <Icon name="up" size={16} />
        </a>
      </div>
    </footer>
  );
}
