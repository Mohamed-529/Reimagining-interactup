import {
  Component,
  lazy,
  Suspense,
  type ErrorInfo,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CIRCLE_ORDER, INTERACTUP_CIRCLES } from '../../data/circles';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import { isHardwareWebGLAvailable, isWebGLAvailable } from '../../lib/webgl';
import type { AudienceId, CircleId } from '../../types/passport';
import { SpotlightCard } from '../ui/SpotlightCard';

interface OrbitalCircleGraphProps {
  readonly activeAudience: AudienceId;
  readonly motionBudget: MotionBudgetState;
  readonly joinedCircles: readonly CircleId[];
  readonly onToggleJoinCircle: (circleId: CircleId) => void;
}

const OrbitalScene = lazy(() => import('./OrbitalScene'));

const AUDIENCE_CORE_HEX: Record<AudienceId, string> = {
  students: '#f59e0b',
  colleges: '#38bdf8',
  companies: '#34d399',
  communities: '#fb7185',
};

interface BoundaryProps {
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}

interface BoundaryState {
  readonly hasError: boolean;
}

class OrbitalWebGLBoundary extends Component<BoundaryProps, BoundaryState> {
  public override state: BoundaryState = { hasError: false };

  public static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Gracefully fall back to 2D accessible orbital node map when WebGL fails.
  }

  public override render() {
    return <>{this.state.hasError ? this.props.fallback : this.props.children}</>;
  }
}

interface AccessibleOrbital2DMapProps {
  readonly selectedCircleId: CircleId;
  readonly onSelectCircle: (circleId: CircleId) => void;
  readonly reasonLabel: string;
}

function AccessibleOrbital2DMap({
  selectedCircleId,
  onSelectCircle,
  reasonLabel,
}: AccessibleOrbital2DMapProps) {
  return (
    <div className="orbital-2d-fallback" data-testid="orbital-2d-fallback">
      <svg
        className="orbital-2d-svg"
        viewBox="0 0 380 280"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Interactive 2D orbital topology of InteractUp's 5 learning circles"
      >
        <ellipse cx="190" cy="142" rx="132" ry="86" stroke="#B7B2CC" strokeDasharray="4 4" />
        <circle cx="190" cy="142" r="26" fill="#FFFFFF" stroke="#6033DE" strokeWidth="2.5" />
        <text
          x="190"
          y="146"
          textAnchor="middle"
          fill="#17161D"
          fontFamily="Inter, sans-serif"
          fontWeight="700"
          fontSize="10"
        >
          NEXUS
        </text>
        {CIRCLE_ORDER.map((id) => {
          const spec = INTERACTUP_CIRCLES[id];
          const isSelected = id === selectedCircleId;
          return (
            <g
              key={id}
              onClick={() => {
                onSelectCircle(id);
              }}
              style={{ cursor: 'pointer' }}
            >
              <line
                x1="190"
                y1="142"
                x2={spec.svgX}
                y2={spec.svgY}
                stroke={spec.accentHex}
                strokeWidth={isSelected ? 2.4 : 1.4}
                strokeOpacity={isSelected ? 0.95 : 0.6}
              />
              <circle
                cx={spec.svgX}
                cy={spec.svgY}
                r={isSelected ? 18 : 13}
                fill="#FFFFFF"
                stroke={spec.accentHex}
                strokeWidth={isSelected ? 3.2 : 2.2}
              />
              <text
                x={spec.svgX}
                y={spec.svgY + 30}
                textAnchor="middle"
                fill="#17161D"
                fontFamily="Inter, sans-serif"
                fontWeight="600"
                fontSize="9.5"
              >
                {spec.shortName}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="orbital-2d-caption">{reasonLabel}</p>
    </div>
  );
}

export function OrbitalCircleGraph({
  activeAudience,
  motionBudget,
  joinedCircles,
  onToggleJoinCircle,
}: OrbitalCircleGraphProps) {
  const [selectedCircleId, setSelectedCircleId] = useState<CircleId>('fluency-debates');
  const [hoveredCircleId, setHoveredCircleId] = useState<CircleId | null>(null);
  const [prefer2DView, setPrefer2DView] = useState<boolean>(motionBudget.reducedMotion);
  const [canvasInView, setCanvasInView] = useState<boolean>(false);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Partial<Record<CircleId, HTMLButtonElement | null>>>({});

  const hasWebGL = useMemo(() => isWebGLAvailable(), []);
  const hardwareAcceleratedWebGL = useMemo(() => isHardwareWebGLAvailable(), []);
  const selectedCircle = INTERACTUP_CIRCLES[selectedCircleId];
  const isJoined = joinedCircles.includes(selectedCircleId);
  const coreColor = AUDIENCE_CORE_HEX[activeAudience];

  useEffect(() => {
    const container = stageContainerRef.current;
    if (container === null || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry !== undefined) {
          setCanvasInView(entry.isIntersecting);
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(container);
    return () => {
      observer.disconnect();
    };
  }, []);

  const show2D = prefer2DView || !hasWebGL;
  const toggleLabel = show2D ? 'Return to 3D Stage' : 'Switch to 2D Accessible Map';
  const sphereHint =
    hoveredCircleId !== null ? 'Click sphere to select' : 'Click any sphere to inspect';
  const runContinuous3DLoop =
    motionBudget.shouldAnimate3D && canvasInView && hardwareAcceleratedWebGL;

  const activateByIndex = (nextIndex: number): void => {
    const nextId = CIRCLE_ORDER[nextIndex];
    if (nextId === undefined) {
      return;
    }
    setSelectedCircleId(nextId);
    tabRefs.current[nextId]?.focus();
  };

  const handleSelectorKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ): void => {
    const total = CIRCLE_ORDER.length;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      activateByIndex((currentIndex + 1) % total);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      activateByIndex((currentIndex - 1 + total) % total);
    } else if (event.key === 'Home') {
      event.preventDefault();
      activateByIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      activateByIndex(total - 1);
    }
  };

  const fallback2D = (
    <AccessibleOrbital2DMap
      selectedCircleId={selectedCircleId}
      onSelectCircle={setSelectedCircleId}
      reasonLabel={
        !hasWebGL
          ? 'Accessible 2D orbital topology active (WebGL unavailable)'
          : 'Accessible 2D orbital topology active (manual view)'
      }
    />
  );

  const previewCircle =
    hoveredCircleId !== null ? INTERACTUP_CIRCLES[hoveredCircleId] : selectedCircle;

  return (
    <section
      id="spatial-stage-section"
      className="editorial-section orbital-section"
      aria-labelledby="spatial-stage-heading"
    >
      <div className="section-header">
        <div>
          <span className="section-kicker">Campus &amp; Peer Circles</span>
          <h2 id="spatial-stage-heading" className="section-title">
            Explore the 5 InteractUp Learning Circles
          </h2>
          <p className="section-subtitle">
            Choose a circle to see a sample activity and save your membership. Live schedules are
            confirmed separately.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={show2D}
          disabled={!hasWebGL}
          onClick={() => {
            setPrefer2DView((current) => !current);
          }}
        >
          {!hasWebGL ? '2D Map Active (WebGL Unavailable)' : toggleLabel}
        </button>
      </div>

      {/* Accessible Keyboard Circle Selector Bar (100% parity with 3D nodes) */}
      <div className="circle-selector-bar" role="tablist" aria-label="InteractUp 5 orbital circles">
        {CIRCLE_ORDER.map((id, index) => {
          const circle = INTERACTUP_CIRCLES[id];
          const isSelected = id === selectedCircleId;
          const circleJoined = joinedCircles.includes(id);
          return (
            <button
              key={id}
              ref={(node) => {
                tabRefs.current[id] = node;
              }}
              id={`circle-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls="circle-detail-hud"
              tabIndex={isSelected ? 0 : -1}
              className={`circle-node-btn${isSelected ? ' circle-node-btn-active' : ''}`}
              onClick={() => {
                setSelectedCircleId(id);
              }}
              onKeyDown={(event) => {
                handleSelectorKeyDown(event, index);
              }}
            >
              <span
                className="circle-dot"
                style={{ backgroundColor: circle.accentHex }}
                aria-hidden="true"
              />
              <span>{circle.shortName}</span>
              {circleJoined && <span className="circle-joined-tag">JOINED</span>}
            </button>
          );
        })}
      </div>

      <div className="orbital-grid">
        <div
          ref={stageContainerRef}
          className="stage-panel orbital-canvas-panel"
          aria-label="Interactive 3D circle network"
        >
          {show2D || !canvasInView ? (
            fallback2D
          ) : (
            <OrbitalWebGLBoundary fallback={fallback2D}>
              <Suspense fallback={fallback2D}>
                <OrbitalScene
                  hardware={hardwareAcceleratedWebGL}
                  coreColor={coreColor}
                  selectedCircleId={selectedCircleId}
                  hoveredCircleId={hoveredCircleId}
                  onSelectCircle={setSelectedCircleId}
                  onHoverCircle={setHoveredCircleId}
                  animate={runContinuous3DLoop}
                />
              </Suspense>
            </OrbitalWebGLBoundary>
          )}

          <div
            className="stage-tooltip-bar"
            data-testid="stage-motion-hud"
            data-motion-mode={motionBudget.reason}
          >
            <div className="stage-tooltip-focus">
              <span
                className="circle-dot"
                style={{ backgroundColor: previewCircle.accentHex }}
                aria-hidden="true"
              />
              <span className="stage-tooltip-name">{previewCircle.shortName}</span>
              <span className="stage-tooltip-meta">
                {joinedCircles.includes(previewCircle.id) ? 'Joined' : 'Explore circle'}
              </span>
            </div>
            <span className="stage-tooltip-hint">
              {motionBudget.reducedMotion ? 'Reduced motion' : sphereHint}
            </span>
          </div>
        </div>

        {/* Live Circle Detail & Quick-Join HUD Card (React Bits Spotlight surface) */}
        <SpotlightCard
          id="circle-detail-hud"
          role="tabpanel"
          ariaLabelledBy={`circle-tab-${selectedCircle.id}`}
          className="circle-hud-card"
          spotlightColor={`${selectedCircle.accentHex}26`}
          disabled={motionBudget.reducedMotion}
          testId="circle-detail-hud"
        >
          <div className="circle-hud-top">
            <span className="badge badge-cyan">
              EXAMPLE · {selectedCircle.durationLabel.toUpperCase()}
            </span>
            <span className="badge badge-verified">{isJoined ? 'JOINED' : 'NOT JOINED'}</span>
          </div>

          <h3 className="circle-hud-title">{selectedCircle.name}</h3>
          <p className="circle-hud-tagline">{selectedCircle.tagline}</p>

          <div className="circle-slot-box">
            <span className="metric-label">MEMBERSHIP</span>
            <span className="metric-value">
              {isJoined ? 'Saved to your profile' : 'Join to save this circle'}
            </span>
          </div>

          <ul className="morph-highlight-list">
            {selectedCircle.rituals.map((ritual) => (
              <li key={ritual}>{ritual}</li>
            ))}
          </ul>

          <div className="circle-hud-actions">
            <button
              type="button"
              className={isJoined ? 'btn btn-secondary' : 'btn btn-primary'}
              aria-pressed={isJoined}
              data-testid="join-circle-button"
              onClick={() => {
                onToggleJoinCircle(selectedCircle.id);
              }}
            >
              {isJoined ? 'Leave Circle' : `Join ${selectedCircle.shortName}`}
            </button>
            <span className="circle-joined-count" data-testid="joined-circles-count">
              {String(joinedCircles.length)} / 5 Circles Joined
            </span>
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}
