import { useReducedMotion } from '../hooks/useReducedMotion';
import { useEffect, useState, useRef, useLayoutEffect } from 'react';
import { metadata } from '../hooks/useRoutePath';
import { goals, audiences, type Receipt, type Programme, type Member, type Application } from './types';
import { confirmed, reasons, useCatalogue, useData, useWrite } from './data';
import { useFilters } from './filters';
import { Icon, Empty, Intro, Loading, ErrorBox, Gate, Consent, Submit, Missing } from './UI';

// Keep the catalogue independent of the Studio animation bundle. Measure relative
// to the list so document scrolling never moves a result.
function useListingPosition(index: number) {
  const row = useRef<HTMLDivElement>(null);
  const previous = useRef(0);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const y = element.offsetTop;
    const delta = previous.current - y;
    previous.current = y;
    if (reduced || !delta) return;
    const offset = Math.sign(delta) * Math.min(48, Math.abs(delta));
    const move = element.animate(
      [{ transform: 'translateY(' + String(offset) + 'px)' }, { transform: 'translateY(0)' }],
      { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
    return () => {
      move.cancel();
    };
  }, [index, reduced]);
  return row;
}
function Listing({ item, index }: Readonly<{ item: Programme; index: number }>) {
  const row = useListingPosition(index);
  const intakeLabel = item.intake === 'interest' ? 'Expression of interest' : 'Programme information';
  return (
    <div className="entry" ref={row}>
      <a className="listing" href={'/explore/' + item.slug}>
        <div>
          <span className="kicker">
            {item.goal} · {item.format}
          </span>
          <h2>{item.title}</h2>
          <p>{item.summary}</p>
          <small>
            {item.audience} · {item.deadline ? 'Closes ' + item.deadline + ' UTC' : intakeLabel}
          </small>
        </div>
        <Icon name="up" size={26} />
      </a>
      <details>
        <summary>
          Preview <span className="sr-only">{item.title}</span>
        </summary>
        <div className="enter">
          <p>{item.eligibility}</p>
          <strong>
            {item.location} · {item.format}
          </strong>
        </div>
      </details>
    </div>
  );
}
function Filters({ goal, search, audience, update }: Readonly<ReturnType<typeof useFilters>>) {
  return (
    <div className="filters">
      <label>
        Search
        <input
          value={search}
          type="search"
          placeholder="Search initiatives or skills"
          onChange={(e) => {
            update('q', e.target.value);
          }}
        />
      </label>
      <label>
        Goal
        <select
          value={goal}
          onChange={(e) => {
            update('goal', e.target.value);
          }}
        >
          <option value="">All goals</option>
          {goals.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label>
        Audience
        <select
          value={audience}
          onChange={(e) => {
            update('audience', e.target.value);
          }}
        >
          <option value="">All audiences</option>
          {audiences.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
function Directory() {
  const { data, error, retry } = useCatalogue();
  const filters = useFilters();
  const { matches, selected } = filters;
  const visible = data?.filter(matches);
  return (
    <div className="wrap page discovery">
      <Intro label="Your next move" title="Explore opportunities">
        {selected
          ? reasons[selected]
          : 'From your first debate to your first field project, find a place to start.'}
      </Intro>
      <div className="goal-index" role="group" aria-label="Quick goals">
        {goals.map((g) => (
          <button
            key={g}
            aria-pressed={filters.goal === g}
            onClick={() => {
              filters.update('goal', filters.goal === g ? '' : g);
            }}
          >
            <Icon name={g} />
            {g}
          </button>
        ))}
      </div>
      <Filters {...filters} />
      {error && <ErrorBox message={error} retry={retry} />}
      {!error && !visible && <Loading />}
      {!error && visible && (
        <>
          <p role="status">
            {visible.length} {visible.length === 1 ? 'initiative' : 'initiatives'}
            {selected ? ' for ' + selected : ''}
          </p>
          <div className="results">
            {visible.map((item, index) => (
              <Listing key={item.slug} index={index} item={item} />
            ))}
          </div>
          {!visible.length &&
            (data?.length ? (
              <Empty label="Clear filters">No matches. Try another goal or a shorter search.</Empty>
            ) : (
              <Empty href="/impact" label="Explore the community">
                No current listings.
              </Empty>
            ))}
        </>
      )}
    </div>
  );
}
function useApplication(item: Programme) {
  const { send, busy, error, result } = useWrite<Receipt>();
  function submit(form: HTMLFormElement) {
    const fields = new FormData(form);
    const body: Application = {
      motivation: fields.get('motivation') as string,
      version: item.version,
      consent: fields.has('consent'),
      website: fields.get('website') as string,
    };
    void send('/opportunities/' + item.slug + '/applications', body);
  }
  return { busy, error, result, submit };
}
function Apply({ item }: Readonly<{ item: Programme }>) {
  const { busy, error, result, submit } = useApplication(item);
  const [count, set] = useState(0);
  const interest = item.intake === 'interest';
  if (result && confirmed(result, 'A'))
    return (
      <div role="status">
        <h3>{interest ? 'Interest registered' : 'Application received'}</h3>
        <p>{result.reference}</p>
        <a className="link" href="/account/applications">
          Track in My Journey <Icon />
        </a>
      </div>
    );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      <label>
        Why are you interested?
        <textarea
          onChange={(e) => {
            set(e.currentTarget.value.length);
          }}
          name="motivation"
          required
          minLength={10}
          maxLength={1200}
        />
      </label>
      <small>{count} / 1200 characters · 10 minimum</small>
      <Consent>
        I agree to share my account name and response with the review team for this opportunity.
      </Consent>
      <Submit
        busy={busy}
        label={interest ? 'Register interest' : 'Submit application'}
        error={error || (result ? 'No reference received. Check My Journey.' : '')}
      />
    </form>
  );
}
function impactSection(slug: string) {
  if (slug === 'mind-nutrients') return '#nutrients';
  if (slug === 'startup-launchpad') return '#startup';
  return '#initiatives';
}
function Next({ item, member }: Readonly<{ item: Programme; member: Member }>) {
  const eligible = item.intake !== 'information' && item.audience !== 'Professionals';
  const section = impactSection(item.slug);
  const applicationLabel = item.intake === 'interest' ? 'Register your interest' : 'Student application';
  return (
    <aside className="sheet application">
      {item.deadline && <span className="kicker">Apply by {item.deadline} · UTC</span>}
      <h2>{eligible ? applicationLabel : 'How to participate'}</h2>
      {eligible && (
        <>
          <p>
            {item.intake === 'interest'
              ? 'Send your interest to this platform’s review team. This does not reserve a place or register you on the official site.'
              : 'Submit for review. You can follow the decision in My Journey.'}
          </p>
          <Gate member={member}>
            <Apply item={item} />
          </Gate>
        </>
      )}
      <a className="link" href={'https://www.interactup.in/' + section}>
        Official programme information <Icon name="up" size={17} />
      </a>
    </aside>
  );
}
function Milestones({ item }: Readonly<{ item: Programme }>) {
  const [index, select] = useState(0);
  const action = {
    information: 'Read the official programme information for the next intake.',
    interest: 'Register interest for review. This does not reserve a place.',
    application: 'Submit an application and follow the decision in My Journey.',
  };
  const steps = [
    ['Check fit', 'Audience · ' + item.audience + ' · See full eligibility below.'],
    [
      'Plan',
      item.deadline
        ? 'Submit by ' + item.deadline + ' at 23:59 UTC.'
        : 'Check the schedule with the organiser before making plans.',
    ],
    ['Take part', action[item.intake]],
  ];
  return (
    <section className="milestones" aria-label="Programme journey">
      <div>
        {steps.map(([name], i) => (
          <button
            key={name}
            aria-pressed={index === i}
            onClick={() => {
              select(i);
            }}
          >
            0{i + 1}
            <span>{name}</span>
          </button>
        ))}
      </div>
      <p key={index} className="enter" aria-live="polite">
        {steps[index]?.[1]}
      </p>
    </section>
  );
}
function Detail({ slug, member }: Readonly<{ slug: string; member: Member }>) {
  const { data: item, error, status, retry } = useData<Programme>('/opportunities/' + slug);
  useEffect(() => {
    if (item) metadata(item.title, item.summary);
    if (status === 404) metadata('Opportunity unavailable', 'Explore current initiatives.');
  }, [item, status]);
  if (status === 404) return <Missing />;
  return (
    <article className="wrap page">
      <a className="link" href="/explore">
        ← All opportunities
      </a>
      {error && <ErrorBox message={error} retry={retry} />}
      {!error && !item && <Loading />}
      {!error && item && (
        <div className="split detail">
          <div>
            <Intro label={item.goal} title={item.title}>
              {item.summary}
            </Intro>
            <Milestones item={item} />
            <dl className="facts unfold">
              {Object.entries({
                'Who can join': item.eligibility,
                Format: item.format,
                Location: item.location,
                Deadline: item.deadline ? item.deadline + ' · 23:59 UTC' : 'No deadline listed',
                Organiser: 'InteractUp',
              }).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <a className="link" href={'/explore?goal=' + item.goal}>
              More in {item.goal} <Icon />
            </a>
          </div>
          <Next member={member} item={item} />
        </div>
      )}
    </article>
  );
}
export default function Explore({ member, slug }: { member: Member; slug: string | undefined }) {
  return slug ? <Detail member={member} slug={slug} /> : <Directory />;
}
