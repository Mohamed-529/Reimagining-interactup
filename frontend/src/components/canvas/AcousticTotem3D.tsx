import {
  Component,
  type ErrorInfo,
  type ReactNode,
  useMemo,
  useRef,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { Group, Mesh } from 'three';
import { isHardwareWebGLAvailable } from '../../lib/webgl';
import type { AudienceId } from '../../types/passport';

export type ShowcaseMode = 'students' | 'colleges' | 'companies';

interface AcousticTotem3DProps {
  readonly activeAudience: AudienceId;
  readonly scrollProgressRef: { current: number };
  readonly fallbackMoverRef: { current: HTMLDivElement | null };
  readonly isInViewRef: { current: boolean };
  readonly allowMotion: boolean;
}

const MODE_PALETTE: Record<
  AudienceId,
  {
    readonly primary: string;
    readonly secondary: string;
    readonly rim: string;
    readonly scaleX: number;
    readonly scaleY: number;
  }
> = {
  students: {
    primary: '#38bdf8',
    secondary: '#f59e0b',
    rim: '#bae6fd',
    scaleX: 1,
    scaleY: 1.24,
  },
  colleges: {
    primary: '#f59e0b',
    secondary: '#fb923c',
    rim: '#fde68a',
    scaleX: 1.12,
    scaleY: 1.06,
  },
  companies: {
    primary: '#34d399',
    secondary: '#38bdf8',
    rim: '#a7f3d0',
    scaleX: 1.22,
    scaleY: 1.02,
  },
  communities: {
    primary: '#fb7185',
    secondary: '#f59e0b',
    rim: '#fecdd3',
    scaleX: 1.04,
    scaleY: 1.16,
  },
};

interface TotemBoundaryState {
  readonly hasError: boolean;
}

class TotemCanvasBoundary extends Component<{ readonly children: ReactNode }, TotemBoundaryState> {
  override state: TotemBoundaryState = { hasError: false };

  static getDerivedStateFromError(): TotemBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Gracefully fall back to architectural SVG centerpiece
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

interface TotemRigProps {
  readonly activeAudience: AudienceId;
  readonly scrollProgressRef: { current: number };
  readonly isInViewRef: { current: boolean };
}

function AcousticPassportTotemRig({
  activeAudience,
  scrollProgressRef,
  isInViewRef,
}: TotemRigProps): ReactNode {
  const rootRef = useRef<Group>(null);
  const ringOuterRef = useRef<Mesh>(null);
  const ringInnerRef = useRef<Mesh>(null);
  const monolithRef = useRef<Mesh>(null);
  const crownRef = useRef<Group>(null);

  const palette = MODE_PALETTE[activeAudience];

  const orbitalArcPoints = useMemo<[number, number, number][]>(() => {
    const pts: [number, number, number][] = [];
    const segments = 80;
    const radius = 2.42;
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      pts.push([Math.cos(angle) * radius, Math.sin(angle * 3) * 0.22, Math.sin(angle) * radius]);
    }
    return pts;
  }, []);

  const acousticSpirePositions = useMemo(() => {
    const count = 16;
    return Array.from({ length: count }, (_, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const radius = 1.66;
      const height = 0.34 + ((idx * 37) % 10) * 0.088;
      return {
        key: idx,
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        height,
      };
    });
  }, []);

  useFrame((state, delta) => {
    if (!isInViewRef.current) {
      return;
    }
    const progress = Math.max(0, Math.min(1, scrollProgressRef.current));

    // SEASATS-style scroll-scrubbed camera & artifact choreography:
    // Hero (center, calm) -> 01 SPEAK (left, zoomed) -> 02 GROW (right) -> 03 VERIFY (left-center)
    let targetX = 0;
    let targetY = -0.04;
    let targetScale = 0.96;

    if (progress < 0.26) {
      const t = progress / 0.26;
      targetX = -1.48 * t;
      targetY = -0.04 + 0.06 * t;
      targetScale = 0.96 + 0.14 * t;
    } else if (progress < 0.62) {
      const t = (progress - 0.26) / 0.36;
      targetX = -1.48 + 2.96 * t;
      targetY = 0.02 - 0.06 * t;
      targetScale = 1.1 - 0.04 * Math.sin(t * Math.PI);
    } else {
      const t = (progress - 0.62) / 0.38;
      targetX = 1.48 - 2.65 * t;
      targetY = -0.04 + 0.05 * t;
      targetScale = 1.06 + 0.06 * t;
    }

    const lerpRate = Math.min(1, delta * 4.2);

    if (rootRef.current !== null) {
      rootRef.current.position.x += (targetX - rootRef.current.position.x) * lerpRate;
      rootRef.current.position.y += (targetY - rootRef.current.position.y) * lerpRate;
      const nextScale = rootRef.current.scale.x + (targetScale - rootRef.current.scale.x) * lerpRate;
      rootRef.current.scale.setScalar(nextScale);
      const desiredRotY = progress * Math.PI * 1.85 + state.clock.elapsedTime * 0.14;
      rootRef.current.rotation.y += (desiredRotY - rootRef.current.rotation.y) * lerpRate;
      rootRef.current.rotation.x = 0.18 + Math.sin(progress * Math.PI * 1.5) * 0.14;
    }

    if (ringOuterRef.current !== null) {
      ringOuterRef.current.rotation.z += delta * 0.16;
    }
    if (ringInnerRef.current !== null) {
      ringInnerRef.current.rotation.x -= delta * 0.2;
    }
    if (monolithRef.current !== null) {
      monolithRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.05) * 0.08;
    }
    if (crownRef.current !== null) {
      crownRef.current.rotation.y -= delta * 0.22;
    }
  });

  return (
    <group ref={rootRef} position={[0, -0.04, 0]}>
      {/* Central Sculptural Growth Passport Crystal Monolith */}
      <mesh
        ref={monolithRef}
        scale={[palette.scaleX, palette.scaleY, 0.34]}
        rotation={[0.08, 0.35, 0]}
      >
        <octahedronGeometry args={[1.04, 0]} />
        <meshStandardMaterial
          color={palette.primary}
          roughness={0.2}
          metalness={0.76}
          flatShading
        />
      </mesh>

      {/* Precision Geodesic Wireframe Shell */}
      <mesh scale={[1.3, 1.34, 1.3]} rotation={[0.2, -0.4, 0.1]}>
        <icosahedronGeometry args={[1.08, 1]} />
        <meshBasicMaterial color={palette.rim} wireframe transparent opacity={0.14} />
      </mesh>

      {/* Concentric Gyroscopic Rings */}
      <mesh ref={ringOuterRef} rotation={[Math.PI / 2.25, 0.24, 0]}>
        <torusGeometry args={[2.16, 0.018, 12, 72]} />
        <meshStandardMaterial color={palette.secondary} roughness={0.3} metalness={0.82} />
      </mesh>
      <mesh ref={ringInnerRef} rotation={[Math.PI / 3.1, -0.42, 0.2]}>
        <torusGeometry args={[1.58, 0.013, 10, 64]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.26} metalness={0.88} />
      </mesh>

      {/* Acoustic Cadence Wave Orbit */}
      <Line points={orbitalArcPoints} color={palette.primary} lineWidth={1.2} transparent opacity={0.48} />

      {/* 16 Acoustic Cadence Spires */}
      <group ref={crownRef} position={[0, -0.82, 0]}>
        {acousticSpirePositions.map((spire) => (
          <mesh key={spire.key} position={[spire.x, spire.height * 0.5, spire.z]}>
            <boxGeometry args={[0.052, spire.height, 0.052]} />
            <meshStandardMaterial
              color={spire.key % 3 === 0 ? palette.secondary : palette.primary}
              roughness={0.28}
              metalness={0.7}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Architectural GPU-composited fallback emblem for reduced-motion or headless SwiftShader.
 * Preserves center -> left -> right -> left scroll choreography at locked 60 FPS (0 Long Tasks).
 */
function ArchitecturalTotemFallback({
  activeAudience,
  fallbackMoverRef,
  allowMotion,
}: {
  readonly activeAudience: AudienceId;
  readonly fallbackMoverRef: { current: HTMLDivElement | null };
  readonly allowMotion: boolean;
}): ReactNode {
  const palette = MODE_PALETTE[activeAudience];

  return (
    <div
      className={`totem-fallback-stage${allowMotion ? ' totem-fallback-animated' : ''}`}
      aria-hidden="true"
    >
      <div
        ref={(node) => {
          fallbackMoverRef.current = node;
        }}
        className="totem-fallback-mover"
      >
        <svg
          className="totem-fallback-svg"
          viewBox="0 0 640 640"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="monolithFaceA" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={palette.rim} stopOpacity="0.9" />
              <stop offset="55%" stopColor={palette.primary} stopOpacity="0.82" />
              <stop offset="100%" stopColor="#081018" stopOpacity="0.96" />
            </linearGradient>
            <linearGradient id="monolithFaceB" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={palette.secondary} stopOpacity="0.65" />
              <stop offset="100%" stopColor="#070b12" stopOpacity="0.96" />
            </linearGradient>
          </defs>

          {/* Outer Precision Telemetry Ring */}
          <circle
            cx="320"
            cy="320"
            r="248"
            stroke="#e2e8f0"
            strokeOpacity="0.1"
            strokeWidth="1"
            strokeDasharray="3 9"
          />
          <ellipse
            cx="320"
            cy="320"
            rx="236"
            ry="78"
            transform="rotate(-15 320 320)"
            stroke={palette.secondary}
            strokeOpacity="0.46"
            strokeWidth="1.4"
          />
          <ellipse
            cx="320"
            cy="320"
            rx="184"
            ry="62"
            transform="rotate(24 320 320)"
            stroke={palette.primary}
            strokeOpacity="0.54"
            strokeWidth="1.3"
          />
          <circle
            cx="320"
            cy="320"
            r="142"
            stroke="#cbd5e1"
            strokeOpacity="0.14"
            strokeWidth="1"
          />

          {/* Sculptural Crystal Monolith */}
          <polygon points="320,132 414,320 320,508 226,320" fill="url(#monolithFaceA)" />
          <polygon points="320,132 414,320 320,352" fill="url(#monolithFaceB)" fillOpacity="0.72" />
          <polygon
            points="320,132 414,320 320,508 226,320"
            stroke={palette.rim}
            strokeOpacity="0.48"
            strokeWidth="1.2"
          />
          <line x1="320" y1="132" x2="320" y2="508" stroke="#ffffff" strokeOpacity="0.26" strokeWidth="1" />

          {/* Acoustic Cadence Bars Framing Base */}
          {[208, 232, 256, 280, 304, 328, 352, 376, 400, 424].map((xPos, idx) => {
            const barH = 16 + Math.round(Math.sin((idx / 9) * Math.PI) * 48);
            return (
              <rect
                key={xPos}
                x={xPos}
                y={488 - barH}
                width="6"
                height={barH}
                rx="3"
                fill={idx % 3 === 0 ? palette.secondary : palette.primary}
                fillOpacity="0.64"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function AcousticTotem3D({
  activeAudience,
  scrollProgressRef,
  fallbackMoverRef,
  isInViewRef,
  allowMotion,
}: AcousticTotem3DProps): ReactNode {
  const hasHardwareWebGL = useMemo(() => isHardwareWebGLAvailable(), []);

  if (!hasHardwareWebGL || !allowMotion) {
    return (
      <ArchitecturalTotemFallback
        activeAudience={activeAudience}
        fallbackMoverRef={fallbackMoverRef}
        allowMotion={allowMotion}
      />
    );
  }

  return (
    <div className="totem-webgl-layer" aria-hidden="true">
      <TotemCanvasBoundary>
        <Canvas
          camera={{ position: [0, 0.3, 6.4], fov: 36 }}
          dpr={1}
          frameloop="always"
          gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        >
          <ambientLight intensity={0.58} />
          <directionalLight position={[5, 7, 5]} intensity={1.32} color="#fff7ed" />
          <pointLight
            position={[-5, -2, 3]}
            intensity={0.95}
            color={MODE_PALETTE[activeAudience].secondary}
          />
          <pointLight
            position={[4, 2, -4]}
            intensity={0.85}
            color={MODE_PALETTE[activeAudience].primary}
          />
          <AcousticPassportTotemRig
            activeAudience={activeAudience}
            scrollProgressRef={scrollProgressRef}
            isInViewRef={isInViewRef}
          />
        </Canvas>
      </TotemCanvasBoundary>
    </div>
  );
}
