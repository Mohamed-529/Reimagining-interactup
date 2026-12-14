import { time } from './format';
import { useState } from 'react';
import { Field, Load, Write } from './Forms';
import type { Metrics, Alert, Preferences, Ticket, Certificate } from './types';
function Meter({ name, n, total }: Readonly<{ name: string; n: number; total: number }>) {
  return (
    <label>
      {name} · {n} of {total} {total > 0 && '(' + String(Math.round((100 * n) / total)) + '%)'}
      <meter min={0} max={total || 1} value={n} />
    </label>
  );
}
export function Impact({ org }: Readonly<{ org?: string }>) {
  const [dates, set] = useState({ start: '2020-01-01', end: new Date().toISOString().slice(0, 10) });
  return (
    <section className="sheet stack">
      <h2>{org ? 'Partner outcomes' : 'Network outcomes'}</h2>
      <p>Enquiries received between these dates, inclusive (UTC).</p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const [from, to] = e.currentTarget.querySelectorAll('input');
          if (!from || !to) return;
          set({ start: from.value, end: to.value });
        }}
      >
        <label>
          From
          <input required type="date" name="start" defaultValue={dates.start} />
        </label>
        <label>
          Through
          <input required type="date" name="end" defaultValue={dates.end} />
        </label>
        <button className="link">Apply dates</button>
      </form>
      <Load<Metrics> path={'impact?' + new URLSearchParams(org ? { ...dates, org } : dates).toString()}>
        {(m) =>
          m.enquiries ? (
            <>
              <h3>
                {m.enquiries} {m.enquiries === 1 ? 'enquiry' : 'enquiries'} · {m.active_partners} active{' '}
                {m.active_partners === 1 ? 'partner' : 'partners'}
              </h3>
              <Meter name="Published" n={m.converted} total={m.enquiries} />
              <Meter name="Accepted" n={m.accepted} total={m.applications} />
              <Meter name="Attended" n={m.attended} total={m.accepted} />
              <Meter name="Completed" n={m.completed} total={m.attended} />
              <p>
                {m.closed} {m.closed === 1 ? 'programme' : 'programmes'} closed · {m.responses}{' '}
                {m.responses === 1 ? 'rating' : 'ratings'}{' '}
                {m.rating !== null && '· ' + String(m.rating) + '/5 average'}
              </p>
            </>
          ) : (
            <p>No enquiries in this period.</p>
          )
        }
      </Load>
    </section>
  );
}
export function Inbox() {
  return (
    <section className="sheet stack">
      <h2>Notifications</h2>
      <Load<Preferences> path="preferences">
        {(p) => (
          <Write
            label="Save preferences"
            path="preferences"
            body={(f) => ({ email: f.has('email'), inbox: f.has('inbox') })}
          >
            <label className="consent">
              <input name="inbox" type="checkbox" defaultChecked={p.inbox} />
              In-app updates
            </label>
            <label className="consent">
              <input name="email" type="checkbox" defaultChecked={p.email} />
              Email updates when configured
            </label>
          </Write>
        )}
      </Load>
      <Load<Alert[]> path="alerts">
        {(rows, reload) => (
          <>
            <button className="link" onClick={reload}>
              Refresh inbox
            </button>
            {rows.some((a) => !a.read) && <Write path="read" label="Mark all read" done={reload} />}
            {!rows.length && <p>No updates yet.</p>}
            {rows.map((a) => (
              <section key={a.key}>
                <strong>
                  {!a.read && 'New · '}
                  {a.title}
                </strong>
                <p>
                  {time(a.at)} · Email {a.delivery}
                </p>
              </section>
            ))}
          </>
        )}
      </Load>
    </section>
  );
}
export function Award({ code }: Readonly<{ code: string }>) {
  return (
    <Load<Certificate> path={'certificate/' + encodeURIComponent(code)}>
      {(c) => (
        <section className="sheet stack">
          <h2>{c.title}</h2>
          <p>
            {c.recipient} · {c.issuer}
          </p>
          <p>Attendance confirmed and completion approved on {time(c.awarded)}.</p>
        </section>
      )}
    </Load>
  );
}
function Pass({ ticket: t, reload }: Readonly<{ ticket: Ticket; reload: () => void }>) {
  const p = t.participant;
  const [ref, token] = location.hash.slice(1).split('.');
  return (
    <article className="sheet stack">
      <h2>{t.title}</h2>
      <p>
        {t.starts.replace('T', ' ')} UTC · {t.phase} · {p.status}
      </p>
      {p.present && <p>Attendance confirmed</p>}
      {t.phase === 'running' && p.status === 'accepted' && !p.present && (
        <Write
          path={'scan/' + t.reference}
          label="Check in"
          done={() => {
            history.replaceState(null, '', '/workspace');
            reload();
          }}
        >
          <label>
            Session code
            <input required name="code" minLength={32} defaultValue={ref === t.reference ? token : ''} />
          </label>
        </Write>
      )}
      {p.credential && (
        <>
          <a className="link" href={'/workspace?certificate=' + p.credential}>
            Growth Passport · programme credential
          </a>
          <small>
            Anyone with this link can view your alias and completion. Share only with trusted reviewers.
          </small>
        </>
      )}
      {t.phase === 'closed' &&
        p.present &&
        (p.rating ? (
          <p>Thank you for your feedback.</p>
        ) : (
          <Write
            path={t.org + '/cases/' + t.reference}
            label="Submit feedback"
            done={reload}
            body={(f) => ({
              action: 'feedback',
              version: t.version,
              participant: p.reference,
              rating: Number(f.get('rating')),
              note: f.get('note'),
            })}
          >
            <Field label="Rating out of five" name="rating" options={['5', '4', '3', '2', '1']} />
            <Field label="What helped you learn?" type="note" name="note" />
          </Write>
        ))}
    </article>
  );
}
export function Tickets() {
  return (
    <Load<Ticket[]> path="tickets">
      {(rows, reload) => (
        <div className="stack">
          <h2>My programmes</h2>
          {!rows.length && <p>No applications for partner programmes yet.</p>}
          <a className="link" href="/explore">
            Explore opportunities →
          </a>
          {rows.map((t) => (
            <Pass key={t.reference} ticket={t} reload={reload} />
          ))}
        </div>
      )}
    </Load>
  );
}
