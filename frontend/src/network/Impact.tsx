import { useState } from 'react';
import { useCatalogue } from './data';
import { goals, audiences } from './types';
import { Loading, Empty, ErrorBox } from './UI';
import { Intro, Icon } from './UI';
export default function Impact() {
  return (
    <div className="wrap page journalism">
      <Intro
        label="Community & impact"
        title={
          <>
            From peers to <em>project teams.</em>
          </>
        }
      >
        Meet through a common interest, exchange a skill and put it to work. Here are two ways InteractUp
        describes its community in action.
      </Intro>
      <Index />
      <section className="field-notes unfold">
        <h2>From brief to outcome</h2>
        <p>
          What can a student team contribute to a stock audit? Follow the work from the company’s records to a
          report.
        </p>
        {[
          [
            '01',
            'Agree the scope',
            'The company and college define which stock to count, the reporting date and who can access the records.',
          ],
          [
            '02',
            'Check the shelves',
            'Student teams compare the physical count with inventory records and flag mismatches for review.',
          ],
          [
            '03',
            'Report the difference',
            'The team returns a list of discrepancies to the organiser. In a linked programme, organisers can also track attendance and approved completions.',
          ],
        ].map(([n, title, copy]) => (
          <details key={n}>
            <summary>
              {n} / {title}
            </summary>
            <p className="enter">{copy}</p>
          </details>
        ))}
        <a href="/workspace" className="link">
          View your organisation’s outcomes <Icon />
        </a>
      </section>
      <PeerStory />
      <section className="split story unfold">
        <div>
          <span className="kicker">02 / Fieldwork</span>
          <h2>See a business up close.</h2>
        </div>
        <div>
          <p>
            In past mystery audits, students observed service at branches and documented the customer
            experience. In stock audits, teams checked physical inventory against records. Each task called
            for careful observation and clear reporting.
          </p>
          <a className="link" href="/partners?type=Company">
            Propose a live project <Icon />
          </a>
        </div>
      </section>
      <p className="credit">
        Source · <a href="https://www.interactup.in/">InteractUp’s initiative and project descriptions</a>,
        reviewed 13 December 2026. Past examples do not indicate current availability.
      </p>
    </div>
  );
}

function PeerStory() {
  return (
    <section className="split story unfold">
      <div>
        <span className="kicker">01 / Peer learning</span>
        <h2>Take a turn teaching.</h2>
      </div>
      <div>
        <p>
          In Mind Nutrients, students study a topic independently and teach it to a small group in ten
          minutes. Explaining a valuation or a new AI workflow gives the presenter practice and peers a place
          to ask questions.
        </p>
        <a className="link" href="/explore?goal=Industry">
          Explore peer learning <Icon />
        </a>
      </div>
    </section>
  );
}

function Index() {
  const { data, error, retry } = useCatalogue();
  const [filter, set] = useState('');
  const [selected, pick] = useState<(typeof goals)[number]>('Communication');
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading />;
  if (!data.length)
    return (
      <Empty href="/partners" label="Suggest a project">
        No published initiatives yet.
      </Empty>
    );
  const rows = data.filter((x) => !filter || x.audience === filter || x.audience === 'Everyone');
  const chosen = rows.filter((x) => x.goal === selected);
  return (
    <section className="index-chart" aria-label="Published initiative counts">
      <div>
        <label>
          Audience
          <select
            value={filter}
            onChange={(e) => {
              set(e.target.value);
            }}
          >
            <option value="">All audiences</option>
            {audiences.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <p role="status">
          <strong>{rows.length}</strong> published {rows.length === 1 ? 'initiative' : 'initiatives'}
        </p>
        <small>Each listing counts once. Open-to-all listings appear in every audience.</small>
      </div>
      <div>
        {goals.map((g) => {
          const n = rows.filter((x) => x.goal === g).length;
          return (
            <button
              className="bar"
              key={g}
              aria-pressed={selected === g}
              onClick={() => {
                pick(g);
              }}
              title={g + ' · ' + String(n) + ' of ' + String(rows.length)}
            >
              {g}
              <span>
                <i style={{ transform: 'scaleX(' + String(n / (rows.length || 1)) + ')' }} />
              </span>
              {n}
            </button>
          );
        })}
        <div aria-live="polite" className="breakdown">
          <b>{selected}</b>
          {chosen.length
            ? chosen.map((x) => (
                <a key={x.slug} href={'/explore/' + x.slug}>
                  {x.title} ↗
                </a>
              ))
            : 'No matches in this audience.'}
        </div>
      </div>
    </section>
  );
}
