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
  }
> = {
  students: { primary: '#f59e0b', secondary: '#38bdf8', rim: '#fde68a' },
  colleges: { primary: '#38bdf8', secondary: '#a78bfa', rim: '#bae6fd' },
  companies: { primary: '#34d399', secondary: '#38bdf8', rim: '#a7f3d0' },
  communities: { primary: '#fb7185', secondary: '#f59e0b', rim: '#fecdd3' },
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
    // Gracefully yield to architectural CSS/SVG centerpiece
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
    const segments = 72;
    const radius = 2.35;
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      pts.push([Math.cos(angle) * radius, Math.sin(angle * 3) * 0.24, Math.sin(angle) * radius]);
    }
    return pts;
  }, []);

  const acousticSpirePositions = useMemo(() => {
    const count = 12;
    return Array.from({ length: count }, (_, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const radius = 1.62;
      const height = 0.45 + ((idx * 37) % 10) * 0.095;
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

    // Smooth Seasats scroll camera framing choreography: center -> left -> right
    let targetX = 0;
    let targetY = -0.05;
    if (progress < 0.34) {
      const t = progress / 0.34;
      targetX = -1.35 * t;
      targetY = -0.05 + 0.08 * t;
    } else if (progress < 0.68) {
      const t = (progress - 0.34) / 0.34;
      targetX = -1.35 + 2.7 * t;
      targetY = 0.03 - 0.08 * t;
    } else {
      const t = (progress - 0.68) / 0.32;
      targetX = 1.35 - 0.25 * t;
      targetY = -0.05;
    }

    const lerpRate = Math.min(1, delta * 4.5);

    if (rootRef.current !== null) {
      rootRef.current.position.x += (targetX - rootRef.current.position.x) * lerpRate;
      rootRef.current.position.y += (targetY - rootRef.current.position.y) * lerpRate;
      const desiredRotY = progress * Math.PI * 1.45 + state.clock.elapsedTime * 0.14;
      rootRef.current.rotation.y += (desiredRotY - rootRef.current.rotation.y) * lerpRate;
      rootRef.current.rotation.x = 0.22 + Math.sin(progress * Math.PI) * 0.12;
    }

    if (ringOuterRef.current !== null) {
      ringOuterRef.current.rotation.z += delta * 0.18;
    }
    if (ringInnerRef.current !== null) {
      ringInnerRef.current.rotation.x -= delta * 0.22;
    }
    if (monolithRef.current !== null) {
      monolithRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.1) * 0.09;
    }
    if (crownRef.current !== null) {
      crownRef.current.rotation.y -= delta * 0.25;
    }
  });

  const monolithScaleX = activeAudience === 'companies' ? 1.18 : activeAudience === 'colleges' ? 0.92 : 1;
  const monolithScaleY = activeAudience === 'students' ? 1.18 : 1;

  return (
    <group ref={rootRef} position={[0, -0.05, 0]}>
      {/* Sculptural Central Growth Passport Crystal Monolith */}
      <mesh
        ref={monolithRef}
        scale={[monolithScaleX, monolithScaleY, 0.34]}
        rotation={[0.08, 0.35, 0]}
      >
        <octahedronGeometry args={[1.05, 0]} />
        <meshStandardMaterial
          color={palette.primary}
          roughness={0.22}
          metalness={0.72}
          flatShading
        />
      </mesh>

      {/* Precision Wireframe Facet Shell */}
      <mesh scale={[1.28, 1.32, 1.28]} rotation={[0.2, -0.4, 0.1]}>
        <icosahedronGeometry args={[1.08, 1]} />
        <meshBasicMaterial color={palette.rim} wireframe transparent opacity={0.16} />
      </mesh>

      {/* Concentric Acoustic Stage Gyroscopic Rings */}
      <mesh ref={ringOuterRef} rotation={[Math.PI / 2.25, 0.24, 0]}>
        <torusGeometry args={[2.12, 0.022, 12, 72]} />
        <meshStandardMaterial color={palette.secondary} roughness={0.32} metalness={0.78} />
      </mesh>
      <mesh ref={ringInnerRef} rotation={[Math.PI / 3.1, -0.42, 0.2]}>
        <torusGeometry args={[1.55, 0.016, 10, 64]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.85} />
      </mesh>

      {/* Flowing Acoustic Wave Orbit */}
      <Line points={orbitalArcPoints} color={palette.primary} lineWidth={1.3} transparent opacity={0.55} />

      {/* 12 Acoustic Cadence Spires (Audio Stage Crown) */}
      <group ref={crownRef} position={[0, -0.78, 0]}>
        {acousticSpirePositions.map((spire) => (
          <mesh key={spire.key} position={[spire.x, spire.height * 0.5, spire.z]}>
            <boxGeometry args={[0.065, spire.height, 0.065]} />
            <meshStandardMaterial
              color={spire.key % 3 === 0 ? palette.primary : palette.secondary}
              roughness={0.3}
              metalness={0.65}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Architectural GPU-composited fallback sculpture for reduced-motion or headless SwiftShader.
 * Preserves the exact center -> left -> right scroll choreography at locked 60 FPS (0 Long Tasks).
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
              <stop offset="0%" stopColor={palette.rim} stopOpacity="0.92" />
              <stop offset="55%" stopColor={palette.primary} stopOpacity="0.82" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="monolithFaceB" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={palette.secondary} stopOpacity="0.72" />
              <stop offset="100%" stopColor="#090c14" stopOpacity="0.96" />
            </linearGradient>
          </defs>

          {/* Concentric Acoustic Gyroscope Rings */}
          <ellipse
            cx="320"
            cy="320"
            rx="236"
            ry="84"
            transform="rotate(-16 320 320)"
            stroke={palette.secondary}
            strokeOpacity="0.48"
            strokeWidth="1.8"
          />
          <ellipse
            cx="320"
            cy="320"
            rx="184"
            ry="66"
            transform="rotate(24 320 320)"
            stroke={palette.primary}
            strokeOpacity="0.56"
            strokeWidth="1.5"
          />
          <circle
            cx="320"
            cy="320"
            r="148"
            stroke="#cbd5e1"
            strokeOpacity="0.16"
            strokeWidth="1"
            strokeDasharray="6 8"
          />

          {/* Sculptural Growth Passport Crystal Monolith */}
          <polygon points="320,136 418,320 320,504 222,320" fill="url(#monolithFaceA)" />
          <polygon points="320,136 418,320 320,356" fill="url(#monolithFaceB)" fillOpacity="0.72" />
          <polygon
            points="320,136 418,320 320,504 222,320"
            stroke={palette.rim}
            strokeOpacity="0.52"
            strokeWidth="1.4"
          />
          <line x1="320" y1="136" x2="320" y2="504" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1" />

          {/* Acoustic Cadence Bars Framing Base */}
          {[208, 232, 256, 280, 304, 328, 352, 376, 400, 424].map((xPos, idx) => {
            const barH = 18 + Math.round(Math.sin((idx / 9) * Math.PI) * 52);
            return (
              <rect
                key={xPos}
                x={xPos}
                y={484 - barH}
                width="7"
                height={barH}
                rx="3.5"
                fill={idx % 3 === 0 ? palette.primary : palette.secondary}
                fillOpacity="0.68"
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
          camera={{ position: [0, 0.35, 6.2], fov: 36 }}
          dpr={1}
          frameloop="always"
          gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        >
          <ambientLight intensity={0.62} />
          <directionalLight position={[5, 7, 5]} intensity={1.35} color="#fff7ed" />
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
