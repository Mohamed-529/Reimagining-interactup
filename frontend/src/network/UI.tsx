import type { ReactNode } from 'react';
import type { Member } from './types';

const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  up: 'M5 19 19 5M6 5h13v13',
  menu: 'M3 7h18M3 17h18',
  close: 'm5 5 14 14M5 19 19 5',
  Communication: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6',
  Leadership: 'M5 22V3m0 1Q8 1 12 4t8 0v10q-4 3-8 0t-7 0',
  Industry: 'M3 7h18v13H3zM8 7V4h8v3M3 11q9 5 18 0M12 12v3',
  Entrepreneurship:
    'M8 10q4-7 13-7 0 9-7 13L8 10ZM8 10l-5 1 3-5 6-1M14 16l-1 5 5-3 1-6M7 15q-4 0-4 6 6 0 6-4M16 8h.01',
  Competitions: 'M6 3h12v5q0 7-6 7T6 8zM6 5H2q0 6 5 6M18 5h4q0 6-5 6M12 15v6M7 21h10',
  Community: 'M11 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM1 20v-1q0-4 6-4t6 4v1M15 4a4 4 0 0 1 0 8m2 3q5 0 5 5',
  campus: 'm1 9 11-6 11 6-11 6L1 9Zm5 3v6q6 4 12 0v-6m4-2v7',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 17l3-7 7-3-3 7z',
  network:
    'M8 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM22 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8 6l8 5m0 2-8 5M5 8v8',
};
export function Icon({ name = 'arrow', size = 20 }: Readonly<{ name?: keyof typeof paths; size?: number }>) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Intro({
  label,
  title,
  children,
}: Readonly<{ label: string; title: ReactNode; children: ReactNode }>) {
  return (
    <header className="intro">
      <span className="kicker">{label}</span>
      <h1>{title}</h1>
      <p>{children}</p>
    </header>
  );
}
export function Loading({ rows = 3 }: Readonly<{ rows?: number }>) {
  return (
    <div role="status" className="skeleton">
      <span className="sr-only">Loading content…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} />
      ))}
    </div>
  );
}
export function ErrorBox({ message, retry }: Readonly<{ message: string; retry: () => void }>) {
  return (
    <div className="failure" role="alert">
      {message}{' '}
      <button className="link" type="button" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
export function Empty({
  children,
  href = '/explore',
  label = 'Explore opportunities',
}: Readonly<{
  children: ReactNode;
  href?: string;
  label?: string;
}>) {
  return (
    <div className="empty">
      <p>{children}</p>
      <a className="link" href={href}>
        {label} <Icon />
      </a>
    </div>
  );
}
export function Missing() {
  return (
    <div className="wrap page lost">
      <Icon name="compass" size={100} />
      <Intro label="404 · Page not found" title="Lost the thread?">
        This page may have moved or the opportunity may have closed.
      </Intro>
      <a className="action" href="/explore">
        Explore opportunities <Icon />
      </a>{' '}
      <a className="link" href="/">
        Return home <Icon />
      </a>
    </div>
  );
}
export function Gate({
  member,
  admin = false,
  children,
}: Readonly<{
  member: Member;
  admin?: boolean;
  children: ReactNode;
}>) {
  if (member.checking) return <Loading rows={2} />;
  if (!member.user)
    return (
      <button
        className="action"
        onClick={() => {
          member.signIn('login');
        }}
      >
        Sign in to continue <Icon />
      </button>
    );
  if (member.user.role !== (admin ? 'platform_admin' : 'student'))
    return (
      <Empty>
        {admin ? 'Platform administrator' : 'Student'} access required. Switch accounts to continue.
      </Empty>
    );
  return <>{children}</>;
}
export function Consent({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <input hidden aria-hidden="true" name="website" autoComplete="off" tabIndex={-1} />
      <label className="consent">
        <input type="checkbox" name="consent" required />
        {children}
      </label>
    </>
  );
}
export function Submit({ busy, error, label }: Readonly<{ busy: boolean; error: string; label: string }>) {
  const action = error ? 'Retry' : label;
  return (
    <>
      {error && (
        <p className="failure" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="action">
        {busy ? 'Sending…' : action} <Icon />
      </button>
    </>
  );
}
