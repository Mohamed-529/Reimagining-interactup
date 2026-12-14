import { verified } from './format';
import { useState } from 'react';
import { Intro, Loading } from '../network/UI';
import { organisations, type Member } from '../network/types';
import { Load, Field, Verification, Write, type Refresh } from './Forms';
import { Cases } from './Cases';
import { Award, Impact, Inbox, Tickets } from './Outcomes';
import type { Person, Org } from './types';
import './life.css';
function Team({ org, admin, reload }: Readonly<{ org: string; admin: boolean; reload: Refresh }>) {
  return (
    <details>
      <summary>Membership and access</summary>
      <Load<Person[]> path={org + '/members'}>
        {(rows, refresh) => (
          <div className="stack">
            {!rows.length && <p>No members assigned.</p>}
            {rows.map((p) => (
              <section key={p.account}>
                <p>
                  {p.alias} · {p.level} · {p.active ? 'Active' : 'Revoked'}
                </p>
                {admin && p.active && (
                  <Write label={'Revoke ' + p.alias} path={org + '/revoke/' + p.account} done={refresh} />
                )}
              </section>
            ))}
            {admin ? (
              <>
                <Write path={org + '/members'} label="Grant access" done={refresh} body={verified}>
                  <Field label="Partner account ID" name="account" />
                  <Field label="Permission" name="level" options={['member', 'owner']} />
                  <Verification />
                </Write>
                <Write path={org + '/disable'} label="Disable organisation" done={reload}>
                  <label className="consent">
                    <input required type="checkbox" />
                    Permanently stop access for this organisation and remove its listings.
                  </label>
                </Write>
              </>
            ) : (
              <p>Request changes through a collaboration message to InteractUp.</p>
            )}
          </div>
        )}
      </Load>
    </details>
  );
}
function Directory({ admin, rows, reload }: Readonly<{ admin: boolean; rows: Org[]; reload: Refresh }>) {
  const [selected, select] = useState('');
  const [stats, refresh] = useState(0);
  const [revision, bump] = useState(0);
  const active = rows.filter((o) => o.active);
  const team = active.find((o) => o.org === selected) ?? active[0];
  return (
    <div className="desk">
      <div className="stack">
        {admin && (
          <details>
            <summary>Register organisation</summary>
            <Write path="organizations" label="Create organisation" body={verified} done={reload}>
              <Field name="name" label="Organisation name" />
              <Field label="Organisation type" name="kind" options={organisations} />
              <Verification />
            </Write>
          </details>
        )}
        {!team ? (
          <p>No active membership. An administrator must verify and grant access.</p>
        ) : (
          <>
            <label>
              Organisation
              <select
                value={team.org}
                onChange={(e) => {
                  select(e.target.value);
                }}
              >
                {active.map((o) => (
                  <option key={o.org} value={o.org}>
                    {o.name} · {o.kind}
                  </option>
                ))}
              </select>
            </label>
            <div key={team.org} className="stack">
              <span className="kicker">{team.level ?? 'Administrator'}</span>
              {(admin || team.level === 'owner') && <Team org={team.org} admin={admin} reload={reload} />}
              {admin && (
                <details>
                  <summary>Link verified enquiry</summary>
                  <Write
                    label="Link enquiry"
                    path={team.org + '/link'}
                    body={verified}
                    done={() => {
                      bump((v) => v + 1);
                      refresh((v) => v + 1);
                    }}
                  >
                    <Field label="Original enquiry reference" name="reference" />
                    <Verification />
                  </Write>
                </details>
              )}
              <Cases
                report={() => {
                  refresh((v) => v + 1);
                }}
                key={revision}
                team={team}
                admin={admin}
              />
            </div>
          </>
        )}
      </div>
      <div className="stack">
        {team && <Impact key={stats} org={team.org} />}
        {admin && (
          <details>
            <summary>All organisations</summary>
            <Impact key={stats} />
          </details>
        )}
        <Inbox />
      </div>
    </div>
  );
}
function Dashboard({ checking, user, signIn }: Readonly<Member>) {
  if (checking) return <Loading />;
  if (!user)
    return (
      <button
        className="action"
        onClick={() => {
          signIn('login');
        }}
      >
        Sign in to continue
      </button>
    );
  const admin = user.role === 'platform_admin';
  if (admin || user.role === 'partner')
    return (
      <Load<Org[]> path="organizations">
        {(rows, reload) => <Directory admin={admin} rows={rows} reload={reload} />}
      </Load>
    );
  return (
    <div className="desk">
      {user.role === 'student' && <Tickets />}
      <Inbox />
    </div>
  );
}
export default function Workspace(member: Readonly<Member>) {
  const code = new URLSearchParams(location.search).get('certificate');
  const admin = member.user?.role === 'platform_admin';
  const title = member.user?.role === 'partner' ? 'Partner workspace' : 'My workspace';
  return (
    <div className="wrap page life" data-role={member.user?.role}>
      {code ? (
        <>
          <Intro label="Growth Passport" title="Programme record">
            Verify attendance and organiser approval.
          </Intro>
          <Award code={code} />
        </>
      ) : (
        <>
          <Intro label={admin ? 'Administration' : 'Workspace'} title={admin ? 'Partnerships' : title}>
            Follow programme decisions, attendance and updates.
          </Intro>
          <Dashboard {...member} />
        </>
      )}
    </div>
  );
}
