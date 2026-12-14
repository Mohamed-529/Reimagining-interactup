import { useState } from 'react';
import { goals } from './types';
import { useCatalogue } from './data';
import { Icon, Empty, ErrorBox, Loading } from './UI';

function Portrait({ lens }: Readonly<{ lens: keyof typeof paths }>) {
  const image = {
    Students: ['voice', 'A student speaking above a torn-paper campus skyline'],
    Colleges: ['network', 'Illustration of three students looking ahead'],
    Companies: ['workshop', 'A clay model of students pitching a project'],
  } as const;
  const [source, description] = image[lens];
  return (
    <div className="portrait">
      <div className="dots" />
      <div className="disc" />
      <svg className="orbits" viewBox="0 0 640 600" fill="none" aria-hidden="true">
        <g stroke="currentColor">
          <ellipse cx="320" cy="300" rx="293" ry="218" transform="rotate(-40 320 300)" />
          <ellipse cx="320" cy="300" rx="323" ry="137" transform="rotate(26 320 300)" />
          <ellipse cx="320" cy="300" rx="321" ry="137" transform="rotate(-25 320 300)" />
        </g>
        <g fill="currentColor">
          <circle cx="73" cy="310" r="6" />
          <circle cx="495" cy="74" r="5" />
          <circle cx="573" cy="395" r="5" />
        </g>
      </svg>
      <picture key={lens} className="enter">
        {lens !== 'Companies' && <source media="(max-width: 760px)" srcSet={'/' + source + '-small.webp'} />}
        <img src={'/' + source + '.webp'} width="1040" height="1040" fetchPriority="high" alt={description} />
      </picture>
      <svg className="orbits front" viewBox="0 0 640 600" fill="none" aria-hidden="true">
        <path d="M36 427C71 558 498 408 615 264" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="257" cy="452" r="5" fill="currentColor" />
      </svg>
      <a className="sat sat1" href="/explore?goal=Communication" aria-label="Explore speaking opportunities">
        <Icon name="Communication" size={29} />
      </a>
      <a className="sat sat2" href="/explore?goal=Competitions" aria-label="Explore competitions">
        <Icon name="Competitions" size={29} />
      </a>
      <a className="sat sat3" href="/explore?goal=Industry" aria-label="Explore industry projects">
        <Icon name="Industry" size={29} />
      </a>
    </div>
  );
}
const paths = {
  Students: [
    'Find your community, join competitions and work on real projects with students and industry partners across India.',
    '/explore',
    'Explore opportunities',
  ],
  Colleges: [
    'Bring a workshop to campus or give student teams a place to lead their own chapter.',
    '/partners?type=College',
    'Plan a campus programme',
  ],
  Companies: [
    'Give students a business question to investigate, from a customer interview to a product trial.',
    '/partners?type=Company',
    'Propose a project',
  ],
} as const;
function Hero() {
  const [lens, set] = useState<keyof typeof paths>('Students');
  const [copy, url, cta] = paths[lens];
  return (
    <section className="wrap hero" data-lens={lens} aria-labelledby="hero-title">
      <div className="hero-copy">
        <a className="kicker" href="/ecosystem">
          <Icon name="network" size={19} />
          The Living Network
        </a>
        <h1 id="hero-title">
          <span>Where</span> <br />
          <span>potential meets</span> <br />
          <em>opportunity.</em>
        </h1>
        <div className="lens" role="group" aria-label="Choose your path">
          {(['Students', 'Colleges', 'Companies'] as const).map((x) => (
            <button
              key={x}
              aria-pressed={x === lens}
              onClick={() => {
                set(x);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        <p key={lens} className="enter" aria-live="polite">
          {copy}
        </p>
        <div className="actions">
          <a className="action" href={url}>
            {cta} <Icon />
          </a>
          <a className="link" href={lens === 'Students' ? '/partners' : '/impact'}>
            {lens === 'Students' ? 'Partner with us' : 'See fieldwork'} <Icon name="up" size={18} />
          </a>
        </div>
      </div>
      <Portrait lens={lens} />
    </section>
  );
}
function Goals() {
  return (
    <section className="moves" aria-labelledby="move-title">
      <div className="wrap">
        <header>
          <h2 id="move-title">Your next move</h2>
          <p>Choose a goal to find opportunities that fit.</p>
        </header>
        <div className="goals">
          {goals.map((goal) => (
            <a key={goal} href={'/explore?goal=' + goal}>
              <Icon name={goal} size={25} />
              {goal}
              <Icon name="up" size={16} />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
function Featured() {
  const { data, retry, error } = useCatalogue();
  return (
    <section className="wrap section">
      <header className="row">
        <h2>Featured initiatives</h2>
        <a className="link" href="/explore">
          View all <Icon />
        </a>
      </header>
      {error && <ErrorBox message={error} retry={retry} />}
      {!error && !data && <Loading />}
      {!error && data && data.length === 0 && (
        <Empty href="/impact" label="Meet the community">
          No initiatives are published today.
        </Empty>
      )}
      {!error &&
        data?.slice(0, 3).map((item, i) => (
          <a key={item.slug} className="feature" href={'/explore/' + item.slug}>
            <span className="kicker">
              0{String(i + 1)} / {item.goal}
            </span>
            <h3>{item.title}</h3>
            <span>
              {item.format} · {item.audience}
            </span>
            <Icon name="up" size={26} />
          </a>
        ))}
    </section>
  );
}
export function Home() {
  return (
    <>
      <Hero />
      <Goals />
      <Featured />
      <NetworkLink />
      <section className="wrap relay section" aria-label="How a campus project works">
        <h2>
          One brief.
          <br />
          <em>Three perspectives.</em>
        </h2>
        <div>
          {[
            [
              'Company',
              'Pose a question',
              'What slows customers down at checkout? A company shares a brief and defines what evidence it needs.',
              '/partners?type=Company',
              'Write a brief',
            ],
            [
              'College',
              'Build a team',
              'A faculty lead finds a group, agrees a schedule and sets ground rules for fieldwork.',
              '/partners?type=College',
              'Host a project',
            ],
            [
              'Student',
              'Report back',
              'Students observe the process, compare notes and present a recommendation.',
              '/explore?goal=Industry',
              'Find fieldwork',
            ],
          ].map(([who, title, body, url, label], i) => (
            <article key={who} className="unfold">
              <span className="kicker">
                0{i + 1} / {who}
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
              <a className="link" href={url}>
                {label} <Icon />
              </a>
            </article>
          ))}
        </div>
      </section>
      <section className="wrap section split">
        <h2>Learning beyond the classroom</h2>
        <div>
          <p>
            Students in InteractUp’s field projects have studied customer service and checked inventory. See
            what a team does on the ground.
          </p>
          <a href="/impact" className="link">
            Community & impact <Icon />
          </a>
        </div>
      </section>
      <section className="moves">
        <div className="wrap section split">
          <h2>Bring a project to campus.</h2>
          <div>
            <p>
              Propose a workshop for your college or invite students to work on a challenge from your company.
            </p>
            <a className="action" href="/partners">
              Start a collaboration <Icon />
            </a>
          </div>
        </div>
      </section>
    </>
  );
}

function NetworkLink() {
  return (
    <section className="night">
      <div className="wrap section split">
        <div className="mini-map" aria-hidden="true">
          <Icon name="network" size={112} />
        </div>
        <div>
          <span className="kicker">The Living Network</span>
          <h2>One interest can lead to another.</h2>
          <p>
            Follow the connections between a debate, a leadership talk and your first pitch. Pick a topic to
            see where it leads.
          </p>
          <a href="/ecosystem" className="action">
            Explore the network <Icon />
          </a>
        </div>
      </div>
    </section>
  );
}
