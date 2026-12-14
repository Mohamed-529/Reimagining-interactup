import { useState } from 'react';
import { useData } from './data';
import { ErrorBox, Gate, Intro, Loading, Empty, Icon } from './UI';
import type { Member, Journey as Entry } from './types';
function Records() {
  const { data, error, retry } = useData<Entry[]>('/me/applications');
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading />;
  if (!data.length)
    return <Empty>You haven’t submitted any applications or expressions of interest yet.</Empty>;
  return <Journal data={data} />;
}
function Journal({ data }: Readonly<{ data: Entry[] }>) {
  const [stage, set] = useState('');
  const visible = data.filter((item) => !stage || item.status === stage);
  return (
    <>
      <label>
        Decision filter
        <select
          value={stage}
          onChange={(e) => {
            set(e.target.value);
          }}
        >
          <option value="">All decisions</option>
          {Array.from(new Set(data.map((x) => x.status))).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <p role="status">{visible.length} records</p>
      {visible.map((item) => (
        <article className="story" key={item.reference}>
          <span className="kicker">
            {item.intake === 'interest' ? 'Interest' : 'Application'} · {item.reference}
          </span>
          <h2>{item.title}</h2>
          <ol>
            {item.history.map((event) => (
              <li key={event.at}>
                {event.at.slice(0, 10)} · {event.status}
              </li>
            ))}
          </ol>
          {item.status === 'accepted' ? (
            <a className="link" href="/workspace">
              Check session details →
            </a>
          ) : (
            <a className="link" href="/explore">
              Find another opportunity →
            </a>
          )}
        </article>
      ))}
    </>
  );
}
export default function Journey(member: Readonly<Member>) {
  return (
    <div className="wrap page journal">
      <Intro title="My Journey" label="Your account">
        Track applications and expressions of interest in one place.
      </Intro>
      <Gate member={member}>
        <a className="link" href="/workspace">
          Programmes and notifications →
        </a>
        <Records key={member.user?.user_id} />
        <a className="link" href="/studio">
          Speaking Studio & Growth Passport <Icon />
        </a>
      </Gate>
    </div>
  );
}
