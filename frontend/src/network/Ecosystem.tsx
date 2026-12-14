import { Component, lazy, Suspense, useState, useEffect, type ReactNode } from 'react';
import { useBatteryAdaptiveMotion } from '../hooks/useBatteryAdaptiveMotion';
import { isWebGLAvailable } from '../lib/webgl';
import { useCatalogue, reasons } from './data';
import { goals, type Goal } from './types';
import { Intro, Icon, Loading, ErrorBox } from './UI';

const Space = lazy(() => import('./Space'));
interface MapProps {
  active: Goal;
  select: (g: Goal) => void;
}
class SafeView extends Component<{ children: ReactNode; fallback: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return <>{this.state.failed ? this.props.fallback : this.props.children}</>;
  }
}
function Planar({ active, select }: Readonly<MapProps>) {
  return (
    <div className="planar">
      <svg viewBox="0 0 500 420" fill="none" aria-hidden="true">
        <g stroke="#b39bea">
          <ellipse cx="250" cy="210" rx="190" ry="168" strokeDasharray="3 6" />
          <path d="M250 42 415 126 415 294 250 378 85 294 85 126Z M250 42V378M85 126 415 294M85 294 415 126" />
          <path d="M250 42 415 294 85 294ZM85 126 415 126 250 378Z" opacity=".5" />
        </g>
      </svg>
      <a className="hub" href="/partners">
        <Icon name="network" size={30} />
        Partners
      </a>
      {goals.map((g, i) => {
        const angle = (i * Math.PI) / 3;
        return (
          <button
            key={g}
            className="node"
            style={{
              left: String(50 + 38 * Math.sin(angle)) + '%',
              top: String(50 - 40 * Math.cos(angle)) + '%',
            }}
            aria-pressed={active === g}
            onClick={() => {
              select(g);
            }}
          >
            <Icon name={g} size={24} />
            {g}
          </button>
        );
      })}
    </div>
  );
}
function InterestMap(props: Readonly<MapProps>) {
  const { shouldAnimate3D } = useBatteryAdaptiveMotion();
  const [capable, setCapable] = useState(false);
  const [spatial, setSpatial] = useState(false);
  useEffect(() => {
    const media = matchMedia('(min-width: 960px)');
    function check() {
      setCapable(shouldAnimate3D && media.matches && isWebGLAvailable());
    }
    check();
    media.addEventListener('change', check);
    return () => {
      media.removeEventListener('change', check);
    };
  }, [shouldAnimate3D]);
  const flat = <Planar {...props} />;
  return (
    <div className="map">
      {capable && spatial ? (
        <SafeView fallback={flat}>
          <Suspense fallback={flat}>
            <Space
              {...props}
              failed={() => {
                setCapable(false);
              }}
            />
          </Suspense>
        </SafeView>
      ) : (
        flat
      )}
      {capable && (
        <button
          type="button"
          className="view-toggle"
          onClick={() => {
            setSpatial(!spatial);
          }}
        >
          {spatial ? 'Use 2D map' : 'Explore in 3D'}
        </button>
      )}
    </div>
  );
}
function Matches({ goal }: Readonly<{ goal: Goal }>) {
  const { data, error, retry } = useCatalogue();
  const items = data?.filter((row) => row.goal === goal);
  return (
    <div className="matches" aria-live="polite">
      <span className="kicker">Your next move</span>
      <h2>{goal}</h2>
      <p>{reasons[goal]}</p>
      {error && <ErrorBox message={error} retry={retry} />}
      {!error && !items && <Loading rows={1} />}
      {!error &&
        items &&
        (items.length ? (
          items.map((row) => (
            <a key={row.slug} href={'/explore/' + row.slug} className="edit">
              {row.title}
              <Icon name="up" />
            </a>
          ))
        ) : (
          <p>No current listings for this interest.</p>
        ))}
      <a className="link" href="/explore">
        All opportunities <Icon />
      </a>
    </div>
  );
}
export default function Ecosystem() {
  const [goal, select] = useState<Goal>('Communication');
  return (
    <div className="wrap page">
      <Intro
        label="Ecosystem"
        title={
          <>
            The Living <em>Network.</em>
          </>
        }
      >
        Select a goal to find an initiative, or choose Partners to connect your organisation.
      </Intro>
      <section className="split atlas">
        <InterestMap active={goal} select={select} />
        <Matches goal={goal} />
      </section>
    </div>
  );
}
