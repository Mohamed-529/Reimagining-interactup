import {
  Component,
  type ErrorInfo,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, type ThreeEvent, useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { Group, Mesh } from 'three';
import {
  CIRCLE_ORDER,
  type CircleNodeSpec,
  INTERACTUP_CIRCLES,
  type NodeGeometryKind,
} from '../../data/circles';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import type { AudienceId, CircleId } from '../../types/passport';
import { SpotlightCard } from '../ui/SpotlightCard';

interface OrbitalCircleGraphProps {
  readonly activeAudience: AudienceId;
  readonly motionBudget: MotionBudgetState;
  readonly joinedCircles: readonly CircleId[];
  readonly onToggleJoinCircle: (circleId: CircleId) => void;
}

const AUDIENCE_CORE_HEX: Record<AudienceId, string> = {
  students: '#f59e0b',
  colleges: '#38bdf8',
  companies: '#34d399',
  communities: '#fb7185',
};

function detectHardwareWebGL(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const context =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');
    if (context === null) {
      return false;
    }
    const gl = context as WebGLRenderingContext;
    const renderer = String(gl.getParameter(gl.RENDERER) ?? '');
    // Keep 60fps smooth: avoid software-rasterized SwiftShader CPU loops in headless/no-GPU browsers
    return !/swiftshader|llvmpipe|software/i.test(renderer);
  } catch {
    return false;
  }
}

function ProceduralGeometry({ kind }: { readonly kind: NodeGeometryKind }): ReactNode {
  if (kind === 'octahedron') {
    return <octahedronGeometry args={[0.32, 0]} />;
  }
  if (kind === 'dodecahedron') {
    return <dodecahedronGeometry args={[0.3, 0]} />;
  }
  if (kind === 'icosahedron') {
    return <icosahedronGeometry args={[0.31, 0]} />;
  }
  if (kind === 'tetrahedron') {
    return <tetrahedronGeometry args={[0.35, 0]} />;
  }
  return <boxGeometry args={[0.42, 0.42, 0.42]} />;
}

interface OrbitalRigProps {
  readonly coreColor: string;
  readonly selectedCircleId: CircleId;
  readonly hoveredCircleId: CircleId | null;
  readonly onSelectCircle: (circleId: CircleId) => void;
  readonly onHoverCircle: (circleId: CircleId | null) => void;
  readonly animate: boolean;
}

function OrbitalNexusRig({
  coreColor,
  selectedCircleId,
  hoveredCircleId,
  onSelectCircle,
  onHoverCircle,
  animate,
}: OrbitalRigProps): ReactNode {
  const orbitGroupRef = useRef<Group>(null);
  const coreRef = useRef<Mesh>(null);

  const ringPoints = useMemo<[number, number, number][]>(() => {
    const pts: [number, number, number][] = [];
    const steps = 64;
    const radius = 2.24;
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      pts.push([Math.cos(a) * radius, Math.sin(a * 2) * 0.16, Math.sin(a) * radius]);
    }
    return pts;
  }, []);

  const nodePositions = useMemo(() => {
    return CIRCLE_ORDER.map((id) => {
      const spec: CircleNodeSpec = INTERACTUP_CIRCLES[id];
      const x = Math.cos(spec.orbitAngleRad) * spec.orbitRadius;
      const z = Math.sin(spec.orbitAngleRad) * spec.orbitRadius;
      return { id, spec, position: [x, spec.elevationY, z] as [number, number, number] };
    });
  }, []);

  useFrame((_state, delta) => {
    if (!animate) {
      return;
    }
    if (orbitGroupRef.current !== null) {
      orbitGroupRef.current.rotation.y += delta * 0.14;
    }
    if (coreRef.current !== null) {
      coreRef.current.rotation.x += delta * 0.16;
      coreRef.current.rotation.z += delta * 0.11;
    }
  });

  const handleNodeClick = (circleId: CircleId) => (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation();
    onSelectCircle(circleId);
  };

  return (
    <group position={[0, 0.28, 0]} rotation={[0.3, 0.36, 0]}>
      {/* Central InteractUp Nexus Core */}
      <mesh ref={coreRef}>
        <icosahedronGeometry args={[0.84, 1]} />
        <meshStandardMaterial color={coreColor} roughness={0.28} metalness={0.52} flatShading />
      </mesh>
      <mesh>
        <icosahedronGeometry args={[1.14, 1]} />
        <meshBasicMaterial color="#94a3b8" wireframe transparent opacity={0.18} />
      </mesh>

      {/* Dual orbital rings */}
      <mesh rotation={[Math.PI / 2.2, 0.18, 0]}>
        <torusGeometry args={[2.24, 0.014, 8, 64]} />
        <meshStandardMaterial color="#3c4b66" roughness={0.45} metalness={0.6} />
      </mesh>
      <Line points={ringPoints} color={coreColor} lineWidth={1.1} transparent opacity={0.46} />

      {/* 5 Interactive Orbiting Circle Nodes */}
      <group ref={orbitGroupRef}>
        {nodePositions.map(({ id, spec, position }) => {
          const isSelected = id === selectedCircleId;
          const isHovered = id === hoveredCircleId;
          const scale = isSelected ? 1.32 : isHovered ? 1.18 : 1;

          return (
            <group key={id} position={position}>
              <mesh
                scale={scale}
                onClick={handleNodeClick(id)}
                onPointerOver={(event) => {
                  event.stopPropagation();
                  document.body.style.cursor = 'pointer';
                  onHoverCircle(id);
                }}
                onPointerOut={() => {
                  document.body.style.cursor = 'auto';
                  onHoverCircle(null);
                }}
              >
                <ProceduralGeometry kind={spec.geometryKind} />
                <meshStandardMaterial
                  color={spec.accentHex}
                  emissive={spec.accentHex}
                  emissiveIntensity={isSelected ? 0.58 : isHovered ? 0.36 : 0.14}
                  roughness={0.25}
                  metalness={0.48}
                  flatShading
                />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]} visible={isSelected || isHovered}>
                <torusGeometry args={[0.52, 0.022, 8, 32]} />
                <meshBasicMaterial color={isSelected ? '#f4f6fa' : spec.accentHex} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}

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

  public override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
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
}: AccessibleOrbital2DMapProps): ReactNode {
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
        <ellipse cx="190" cy="142" rx="132" ry="86" stroke="#3C4B66" strokeDasharray="4 4" />
        <circle cx="190" cy="142" r="26" fill="#171D28" stroke="#F59E0B" strokeWidth="2.5" />
        <text
          x="190"
          y="146"
          textAnchor="middle"
          fill="#F4F6FA"
          fontFamily="JetBrains Mono, monospace"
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
                strokeWidth={isSelected ? 2.2 : 1}
                strokeOpacity={isSelected ? 0.95 : 0.45}
              />
              <circle
                cx={spec.svgX}
                cy={spec.svgY}
                r={isSelected ? 18 : 13}
                fill="#090A0F"
                stroke={spec.accentHex}
                strokeWidth={isSelected ? 3 : 2}
              />
              <text
                x={spec.svgX}
                y={spec.svgY + 30}
                textAnchor="middle"
                fill="#F4F6FA"
                fontFamily="JetBrains Mono, monospace"
                fontSize="9"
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
}: OrbitalCircleGraphProps): ReactNode {
  const [selectedCircleId, setSelectedCircleId] = useState<CircleId>('fluency-debates');
  const [hoveredCircleId, setHoveredCircleId] = useState<CircleId | null>(null);
  const [prefer2DView, setPrefer2DView] = useState<boolean>(false);
  const [canvasInView, setCanvasInView] = useState<boolean>(false);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Partial<Record<CircleId, HTMLButtonElement | null>>>({});

  const hasWebGL = useMemo(() => {
    if (typeof document === 'undefined') {
      return false;
    }
    try {
      const c = document.createElement('canvas');
      return (c.getContext('webgl2') ?? c.getContext('webgl')) !== null;
    } catch {
      return false;
    }
  }, []);
  const hardwareAcceleratedWebGL = useMemo(() => detectHardwareWebGL(), []);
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
            Click any orbiting sphere—or use the circle tabs below—to preview live peer rooms,
            upcoming batch timings, and reserve your spot.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={prefer2DView}
          onClick={() => {
            setPrefer2DView((current) => !current);
          }}
        >
          {show2D ? 'Return to 3D Stage' : 'Switch to 2D Accessible Map'}
        </button>
      </div>

      {/* Accessible Keyboard Circle Selector Bar (100% parity with 3D nodes) */}
      <div
        className="circle-selector-bar"
        role="tablist"
        aria-label="InteractUp 5 orbital circles"
      >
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
          {show2D ? (
            fallback2D
          ) : (
            <OrbitalWebGLBoundary fallback={fallback2D}>
              <Canvas
                frameloop={runContinuous3DLoop ? 'always' : 'demand'}
                dpr={1}
                camera={{ position: [0, 1.35, 6.0], fov: 42 }}
                gl={{ antialias: hardwareAcceleratedWebGL, powerPreference: 'low-power' }}
              >
                <ambientLight intensity={0.75} />
                <directionalLight position={[5, 6, 4]} intensity={1.4} color="#fff7ed" />
                <pointLight position={[-4, -3, 3]} intensity={0.8} color={coreColor} />
                <OrbitalNexusRig
                  coreColor={coreColor}
                  selectedCircleId={selectedCircleId}
                  hoveredCircleId={hoveredCircleId}
                  onSelectCircle={setSelectedCircleId}
                  onHoverCircle={setHoveredCircleId}
                  animate={runContinuous3DLoop}
                />
              </Canvas>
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
                {String(previewCircle.activePeers)} active peers &middot; {previewCircle.nextBatch}
              </span>
            </div>
            <span className="stage-tooltip-hint">
              {motionBudget.reducedMotion
                ? 'Reduced motion'
                : hoveredCircleId !== null
                  ? 'Click sphere to select'
                  : 'Click any sphere to inspect'}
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
            <span className="badge badge-cyan">{selectedCircle.durationLabel.toUpperCase()}</span>
            <span className="badge badge-verified">
              {String(selectedCircle.activePeers)} ACTIVE PEERS
            </span>
          </div>

          <h3 className="circle-hud-title">{selectedCircle.name}</h3>
          <p className="circle-hud-tagline">{selectedCircle.tagline}</p>

          <div className="circle-slot-box">
            <span className="metric-label">NEXT LIVE BATCH</span>
            <span className="metric-value">{selectedCircle.nextBatch}</span>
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
              {isJoined ? 'Spot Reserved · Leave Circle' : `Join ${selectedCircle.shortName}`}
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
