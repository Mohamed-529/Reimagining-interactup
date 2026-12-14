import { useState } from 'react';
import { useData, useWrite } from './data';
import { Gate, ErrorBox, Intro, Loading, Submit } from './UI';
import { goals, audiences, type Member, type Programme, type RecordItem, type Stage } from './types';

const sections = ['Enquiries', 'Applications', 'Opportunities'] as const;
const pageSize = 25;
function Decision({ item, reload }: Readonly<{ item: RecordItem; reload: () => void }>) {
  const { send, error, busy } = useWrite<{ reference: string; status: Stage }>();
  const [next, setNext] = useState(item.actions[0]);
  function decide() {
    if (next)
      void send('/admin/intake/' + item.reference, { status: next }, 'PATCH').then((out) => {
        if (out?.status === next) reload();
      });
  }
  return (
    <>
      {next && (
        <div className="actions">
          <label>
            Next status
            <select
              disabled={busy}
              value={next}
              onChange={(e) => {
                setNext(e.target.value as Stage);
              }}
            >
              {item.actions.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <button type="button" disabled={busy} className="action" onClick={decide}>
            {busy ? 'Saving…' : 'Update status'}
          </button>
        </div>
      )}
      {error && <ErrorBox message={error} retry={reload} />}
    </>
  );
}
function Review({ item, reload }: Readonly<{ item: RecordItem; reload: () => void }>) {
  return (
    <details className="case">
      <summary>
        {item.kind === 'enquiry' ? item.organisation : item.title + ' · ' + item.alias} · {item.status}{' '}
        <small>{item.reference}</small>
      </summary>
      {item.kind === 'enquiry' ? (
        <>
          <h3>
            {item.organisation_type} · {item.objective} · {item.pathway}
          </h3>
          <p>
            {item.audience} · {item.region}
          </p>
          <p>{item.requirements}</p>
          <p>
            {item.contact} · <a href={'mailto:' + item.email}>{item.email}</a>
          </p>
        </>
      ) : (
        <p>
          {item.intake} · {item.motivation}
        </p>
      )}
      <small>Consent recorded {item.consent_at}</small>
      <ol>
        {item.history.map((e) => (
          <li key={e.at}>
            {e.status} · {e.at} {e.actor}
          </li>
        ))}
      </ol>
      <Decision key={item.status} item={item} reload={reload} />{' '}
    </details>
  );
}
function Queue({ applications }: Readonly<{ applications: boolean }>) {
  const [confirmation, confirmUpdate] = useState('');
  const [pending, filter] = useState(false);
  const [query, search] = useState('');
  const [offset, setOffset] = useState(0);
  const { data, error, retry } = useData<RecordItem[]>(
    '/admin/intake?kind=' + (applications ? 'application' : 'enquiry') + '&offset=' + String(offset),
  );
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading />;
  const actionable = data.filter((item) => item.actions.length > 0);
  const visible = (pending ? actionable : data).filter((item) =>
    [item.reference, item.kind === 'enquiry' ? item.organisation : item.title]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      {confirmation && (
        <p role="status" className="receipt">
          {confirmation}
        </p>
      )}
      <div className="queue-tools">
        <label>
          Find on this page
          <input
            type="search"
            placeholder="Reference, title or organisation"
            value={query}
            onChange={(e) => {
              search(e.target.value);
            }}
          />
        </label>
        <button
          aria-pressed={pending}
          onClick={() => {
            filter(!pending);
          }}
        >
          Actionable · {actionable.length}
        </button>
        <span role="status">
          {visible.length} of {data.length} shown
        </span>
      </div>
      <div className="row">
        <p role="status">
          {data.length
            ? 'Review submissions in order of arrival, newest first.'
            : 'No submissions on this page.'}
        </p>
        <button className="link" onClick={retry}>
          Refresh queue
        </button>
      </div>
      {visible.map((item) => (
        <Review
          key={item.reference}
          item={item}
          reload={() => {
            confirmUpdate('Status saved for ' + item.reference);
            retry();
          }}
        />
      ))}
      <div className="actions">
        {offset > 0 && (
          <button
            className="link"
            onClick={() => {
              setOffset(offset - pageSize);
            }}
          >
            Previous
          </button>
        )}
        {data.length === pageSize && (
          <button
            className="link"
            onClick={() => {
              setOffset(offset + pageSize);
            }}
          >
            Next
          </button>
        )}
      </div>
    </>
  );
}
function Slug({ item }: Readonly<{ item: Programme | undefined }>) {
  return (
    <label>
      URL slug
      <input
        required
        readOnly={Boolean(item)}
        name="slug"
        defaultValue={item?.slug}
        minLength={2}
        maxLength={70}
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
      />
    </label>
  );
}
function EditorFields({ item }: Readonly<{ item: Programme | undefined }>) {
  const text = (key: 'title' | 'location' | 'format' | 'eligibility', name: string) => (
    <label>
      {name}
      <input
        name={key}
        defaultValue={item?.[key]}
        required
        minLength={key === 'eligibility' ? 5 : 2}
        maxLength={key === 'eligibility' ? 360 : 120}
      />
    </label>
  );
  const select = (key: 'goal' | 'audience' | 'status' | 'intake', name: string, list: readonly string[]) => (
    <label>
      {name}
      <select name={key} defaultValue={item?.[key]}>
        {list.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      {text('title', 'Programme title')}
      <Slug item={item} />
      {select('goal', 'Goal', goals)}
      {select('audience', 'Audience', audiences)}
      {text('location', 'Location')}
      {text('format', 'Format')}
      {text('eligibility', 'Eligibility')}
      <label>
        Summary
        <textarea required name="summary" minLength={10} maxLength={1200} defaultValue={item?.summary} />
      </label>
      {select('intake', 'Intake', ['information', 'interest', 'application'])}
      <label>
        Deadline (UTC, required for applications)
        <input type="date" name="deadline" defaultValue={item?.deadline ?? ''} />
      </label>
      {select('status', 'Publication status', ['draft', 'published', 'expired'])}
    </>
  );
}
function Editor({ item, done }: Readonly<{ item?: Programme | undefined; done: (title: string) => void }>) {
  const { send, error, busy } = useWrite<Programme>();
  return (
    <form
      className="stack sheet"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        void send('/admin/opportunities', {
          ...Object.fromEntries(form),
          deadline: form.get('deadline') || null,
          version: item?.version ?? 0,
        }).then((row) => {
          if (row?.title) done(row.title);
        });
      }}
    >
      <h2>{item ? 'Edit opportunity' : 'New opportunity'}</h2>
      <fieldset className="stack" disabled={busy}>
        <EditorFields item={item} />
      </fieldset>
      <Submit label="Save opportunity" busy={busy} error={error} />
    </form>
  );
}
function Catalogue() {
  const { data, error, retry } = useData<Programme[]>('/admin/opportunities');
  const [slug, edit] = useState('');
  const [saved, setSaved] = useState('');
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading />;
  return (
    <div className="split detail">
      <div>
        <button
          className="link"
          onClick={() => {
            edit('');
            setSaved('');
          }}
        >
          + New opportunity
        </button>
        {saved && <p role="status">Saved {saved}</p>}
        {!data.length && <p>Publish your first opportunity with the form.</p>}
        {data.map((row) => (
          <button
            key={row.slug}
            className="edit"
            onClick={() => {
              edit(row.slug);
              setSaved('');
            }}
          >
            {row.title} · {row.status}
          </button>
        ))}
      </div>
      <Editor
        key={slug}
        item={data.find((i) => i.slug === slug)}
        done={(title) => {
          setSaved(title);
          edit('');
          retry();
        }}
      />
    </div>
  );
}
export default function Admin(member: Readonly<Member>) {
  const [section, set] = useState<(typeof sections)[number]>('Enquiries');
  return (
    <div className="wrap page operations">
      <Intro label="Administration" title="Review workspace">
        Manage submissions and programme publication.
      </Intro>
      <Gate member={member} admin>
        <a className="link" href="/workspace">
          Programmes and notifications →
        </a>
        <div className="actions tabs">
          {sections.map((s) => (
            <button
              key={s}
              className="link"
              aria-pressed={section === s}
              onClick={() => {
                set(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
        {section === 'Opportunities' ? (
          <Catalogue />
        ) : (
          <Queue key={section} applications={section === 'Applications'} />
        )}
      </Gate>
    </div>
  );
}
