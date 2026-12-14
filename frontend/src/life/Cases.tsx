import { time } from './format';
import { useState } from 'react';
import { goals, objectives, pathways } from '../network/types';
import { Field, Load, Write, type Refresh } from './Forms';
import type { Org, Participant, Case, Result } from './types';
type Context = { item: Case; admin: boolean; owner: boolean; reload: Refresh };
const endpoint = (c: Case) => c.org + '/cases/' + c.reference;
function Draft({ item, reload }: Readonly<Context>) {
  return (
    <details>
      <summary>{item.plan ? 'Edit draft' : 'Draft a programme'}</summary>
      <Write
        path={endpoint(item)}
        done={reload}
        label="Save draft"
        body={(f) => ({ version: item.version, action: 'draft', plan: Object.fromEntries(f) })}
      >
        <Field label="Programme title" initial={item.plan?.title} name="title" />
        <Field label="Overview" initial={item.plan?.summary} name="summary" type="note" />
        <Field label="Goal" initial={item.plan?.goal} name="goal" options={goals} />
        <Field label="Eligibility" initial={item.plan?.eligibility} name="eligibility" min={5} />
        <Field label="Location" initial={item.plan?.location} name="location" />
        <Field label="Apply through (UTC)" initial={item.plan?.deadline} name="deadline" type="date" />
        <Field
          label="Session start (UTC, after deadline day)"
          initial={item.plan?.starts}
          name="starts"
          type="datetime-local"
        />
      </Write>
    </details>
  );
}
function Row({ item, admin, reload, person: p }: Context & { person: Participant }) {
  const props = { path: endpoint(item), done: reload };
  const attendance = p.present ? 'Checked in' : 'No check-in';
  const base = { version: item.version, participant: p.reference };
  return (
    <section className="stack">
      <h4>
        {p.alias} · {p.status}
      </h4>
      <small>{p.reference}</small>
      {p.motivation && <p>{p.motivation}</p>}
      {p.rating && (
        <p>
          {p.rating}/5 · {p.feedback}
        </p>
      )}
      {item.phase === 'published' && admin && p.status === 'submitted' && (
        <div className="actions">
          <Write {...props} label="Accept" body={() => ({ ...base, action: 'accept' })} />
          <Write {...props} label="Reject" body={() => ({ ...base, action: 'reject' })} />
        </div>
      )}
      {p.status === 'accepted' && <p>{p.completed ? 'Completed' : attendance}</p>}
      {item.phase === 'running' && p.status === 'accepted' && !p.completed && (
        <>
          <details>
            <summary>Correct attendance</summary>
            <Write
              {...props}
              label={p.present ? 'Mark absent' : 'Mark present'}
              body={(f) => ({ ...base, action: 'correct', present: !p.present, note: f.get('note') })}
            >
              <Field label="Reason and evidence" name="note" type="note" />
            </Write>
          </details>
          {p.present && (
            <Write {...props} label="Approve completion" body={() => ({ ...base, action: 'complete' })} />
          )}
        </>
      )}
    </section>
  );
}
const steps = {
  submitted: ['review', 'Begin review'],
  reviewing: ['endorse', 'Endorse proposal'],
  draft: ['publish', 'Publish programme'],
  published: ['start', 'Start session'],
  running: ['close', 'Close programme'],
} as const;
function Controls(props: Context & { issue: (result: Result) => void }) {
  const { item, admin, owner, reload, issue } = props;
  const { phase, version } = item;
  const path = endpoint(item);
  const button = (action: string, label: string) => (
    <Write
      path={path}
      label={label}
      done={action === 'issue' ? issue : reload}
      body={() => ({ action, version })}
    />
  );
  const next =
    phase === 'submitted' ||
    phase === 'reviewing' ||
    phase === 'draft' ||
    phase === 'published' ||
    phase === 'running'
      ? steps[phase]
      : null;
  return (
    <>
      {admin && (phase === 'approved' || phase === 'draft') && <Draft {...props} />}
      {admin && phase === 'published' && (
        <small>Decide every application before starting at the scheduled time.</small>
      )}
      {admin && phase === 'running' && (
        <small>Check attendance and approve completions before closing. Closure locks the register.</small>
      )}
      <div className="actions">
        {admin && next && button(next[0], next[1])}
        {owner && phase === 'endorsed' && button('approve', 'Approve collaboration')}
        {(owner || admin) && (phase === 'reviewing' || phase === 'endorsed') && button('decline', 'Decline')}
        {(owner || admin) &&
          (phase === 'published' || phase === 'running') &&
          button('remind', 'Remind participants')}
        {(owner || admin) && phase === 'running' && button('issue', 'Open QR check-in')}
      </div>
      <details>
        <summary>Send a message</summary>
        <Write
          label="Post message"
          path={path}
          done={reload}
          body={(f) => ({ action: 'message', version, note: f.get('note') })}
        >
          <Field label="Shared with the organisation and administrators" name="note" type="note" />
        </Write>
      </details>
    </>
  );
}
function RecordView(props: Context & { issue: (result: Result) => void }) {
  const { item: c } = props;
  return (
    <article className="sheet stack">
      <span className="kicker">
        {c.phase} · {c.reference}
      </span>
      <h2>{c.plan?.title ?? c.subject}</h2>
      <p>{c.scope}</p>
      <p>{c.brief}</p>
      {c.plan && (
        <section>
          <h3>
            {c.plan.goal} · {c.plan.location}
          </h3>
          <p>{c.plan.summary}</p>
          <p>{c.plan.eligibility}</p>
          <p>
            Apply by {c.plan.deadline} · Starts {c.plan.starts.replace('T', ' ')} UTC
          </p>
        </section>
      )}
      <ol className="thread">
        {c.timeline.map((e, i) => (
          <li key={i}>
            <strong>{e.label}</strong> · {e.author}
            <br />
            <small>{time(e.at)}</small>
            {e.text && <p>{e.text}</p>}
          </li>
        ))}
      </ol>
      <Controls {...props} />
      {c.people.length > 0 && <Register {...props} />}
    </article>
  );
}
const cohorts = {
  Participants: () => true,
  Accepted: (p: Participant) => p.status === 'accepted',
  Attended: (p: Participant) => p.present,
  'With completion': (p: Participant) => !!p.completed,
};
function Register(props: Readonly<Context>) {
  const [group, select] = useState<keyof typeof cohorts>('Participants');
  const { people } = props.item;
  const visible = people.filter(cohorts[group]);
  return (
    <section className="stack">
      <h3>Participants · {people.length}</h3>
      <div className="pipeline" role="group" aria-label="Filter programme outcomes">
        {(Object.keys(cohorts) as (keyof typeof cohorts)[]).map((key) => (
          <button
            key={key}
            aria-pressed={key === group}
            onClick={() => {
              select(key);
            }}
          >
            {key === 'Participants' ? 'All' : key} · {people.filter(cohorts[key]).length}
          </button>
        ))}
      </div>
      {!visible.length && <p role="status">No participants at this stage.</p>}
      {visible.map((person) => (
        <Row {...props} key={person.reference} person={person} />
      ))}
    </section>
  );
}
function Proposal({ org, reload }: Readonly<{ org: string; reload: Refresh }>) {
  return (
    <details>
      <summary>Propose a collaboration</summary>
      <Write
        path={org + '/cases'}
        label="Submit proposal"
        done={reload}
        body={(f) => ({ ...Object.fromEntries(f), consent: true })}
      >
        <Field label="Objective" name="objective" options={objectives} />
        <Field label="Format" name="pathway" options={pathways} />
        <Field label="Region" name="region" />
        <Field label="Audience" name="audience" />
        <Field label="Requirements" name="requirements" type="note" />
        <label className="consent">
          <input type="checkbox" required />
          Share this proposal and my account contact with InteractUp for review.
        </label>
      </Write>
    </details>
  );
}
export function Cases({ team, admin, report }: Readonly<{ team: Org; admin: boolean; report: Refresh }>) {
  const [stage, filter] = useState('');
  const [qr, set] = useState<Result>();
  return (
    <div className="stack">
      {qr?.qr && qr.expires && (
        <section className="sheet">
          <h3>Check-in · {qr.reference}</h3>
          <img src={qr.qr} alt="Scan to open student check-in" />
          <p>{qr.code}</p>
          <p>Expires {time(qr.expires)}. A new code replaces this one.</p>
          <button
            className="link"
            onClick={() => {
              set(undefined);
            }}
          >
            Hide code
          </button>
        </section>
      )}
      <Load<Case[]> path={team.org + '/cases'}>
        {(rows, retry) => {
          const reload = () => {
            retry();
            report();
          };
          return (
            <>
              <div className="actions">
                <h2>Collaborations</h2>
                <button className="link" onClick={reload}>
                  Refresh cases
                </button>
              </div>
              {!admin && <Proposal org={team.org} reload={reload} />}
              {!rows.length && <p>No enquiries linked to this organisation yet.</p>}
              {rows.length > 0 && (
                <div className="pipeline" role="group" aria-label="Collaboration stage">
                  {['', ...new Set(rows.map((item) => item.phase))].map((x) => (
                    <button
                      key={x}
                      aria-pressed={stage === x}
                      onClick={() => {
                        filter(x);
                      }}
                    >
                      {x || 'All'} · {rows.filter((item) => !x || x === item.phase).length}
                    </button>
                  ))}
                </div>
              )}
              {stage && !rows.some((item) => item.phase === stage) && (
                <button
                  className="link"
                  onClick={() => {
                    filter('');
                  }}
                >
                  Stage empty · Show all cases
                </button>
              )}
              {rows
                .filter((item) => !stage || item.phase === stage)
                .map((item) => (
                  <RecordView
                    key={item.reference}
                    item={item}
                    admin={admin}
                    owner={team.level === 'owner'}
                    reload={reload}
                    issue={(r) => {
                      set(r);
                      reload();
                    }}
                  />
                ))}
            </>
          );
        }}
      </Load>
    </div>
  );
}
