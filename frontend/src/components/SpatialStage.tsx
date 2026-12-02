import { Component, type ErrorInfo, type ReactNode, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { Group, Mesh } from 'three';
import type { AudienceId } from '../types/passport';

interface SpatialStageProps {
  readonly activeAudience: AudienceId;
  readonly animate: boolean;
  readonly motionReason: 'active' | 'prefers-reduced-motion' | 'low-battery';
}

interface StageColors {
  readonly core: string;
  readonly ring: string;
  readonly node: string;
}

const AUDIENCE_PALETTE: Record<AudienceId, StageColors> = {
  students: { core: '#f59e0b', ring: '#38bdf8', node: '#34d399' },
  colleges: { core: '#38bdf8', ring: '#f59e0b', node: '#34d399' },
  companies: { core: '#34d399', ring: '#38bdf8', node: '#f59e0b' },
  communities: { core: '#fb7185', ring: '#f59e0b', node: '#38bdf8' },
};

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const context =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');
    return context !== null;
  } catch {
    return false;
  }
}

interface ProceduralRigProps {
  readonly colors: StageColors;
  readonly animate: boolean;
}

function ProceduralNexusRig({ colors, animate }: ProceduralRigProps): ReactNode {
  const rigRef = useRef<Group>(null);
  const coreRef = useRef<Mesh>(null);
  const orbitRingRef = useRef<Mesh>(null);

  const orbitPoints = useMemo<[number, number, number][]>(() => {
    const points: [number, number, number][] = [];
    const segments = 48;
    const radius = 2.05;
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      points.push([Math.cos(angle) * radius, Math.sin(angle * 2) * 0.28, Math.sin(angle) * radius]);
    }
    return points;
  }, []);

  useFrame((_state, delta) => {
    if (!animate) {
      return;
    }
    if (rigRef.current !== null) {
      rigRef.current.rotation.y += delta * 0.24;
    }
    if (coreRef.current !== null) {
      coreRef.current.rotation.x += delta * 0.18;
      coreRef.current.rotation.z += delta * 0.12;
    }
    if (orbitRingRef.current !== null) {
      orbitRingRef.current.rotation.z -= delta * 0.16;
    }
  });

  const satellites: readonly [number, number, number][] = [
    [2.05, 0.2, 0],
    [-1.02, -0.25, 1.78],
    [-1.02, 0.28, -1.78],
  ];

  return (
    <group ref={rigRef} rotation={[0.28, 0.55, 0]}>
      {/* Low-poly central Nexus icosahedron (zero .glb assets) */}
      <mesh ref={coreRef}>
        <icosahedronGeometry args={[1.05, 0]} />
        <meshStandardMaterial
          color={colors.core}
          roughness={0.35}
          metalness={0.45}
          flatShading
        />
      </mesh>

      {/* Outer architectural wireframe shell */}
      <mesh>
        <icosahedronGeometry args={[1.38, 0]} />
        <meshBasicMaterial color={colors.ring} wireframe transparent opacity={0.42} />
      </mesh>

      {/* Procedural orbital torus ring */}
      <mesh ref={orbitRingRef} rotation={[Math.PI / 2.4, 0.2, 0]}>
        <torusGeometry args={[1.82, 0.025, 8, 42]} />
        <meshStandardMaterial color={colors.ring} roughness={0.4} metalness={0.6} />
      </mesh>

      {/* Precision trajectory line connecting the 3 learning circles */}
      <Line points={orbitPoints} color={colors.node} lineWidth={1.2} transparent opacity={0.55} />

      {/* Three low-poly Circle Nodes: Wellness, Fluency, Startup Launchpad */}
      {satellites.map((position, index) => (
        <mesh key={index} position={position}>
          <octahedronGeometry args={[0.24, 0]} />
          <meshStandardMaterial
            color={index === 0 ? colors.node : colors.ring}
            roughness={0.3}
            metalness={0.5}
            flatShading
          />
        </mesh>
      ))}
    </group>
  );
}

interface StageBoundaryProps {
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}

interface StageBoundaryState {
  readonly hasError: boolean;
}

class WebGLStageBoundary extends Component<StageBoundaryProps, StageBoundaryState> {
  public override state: StageBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): StageBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Gracefully fall back to procedural SVG schematic when WebGL context is unavailable.
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function ProceduralSvgFallback({ colors }: { readonly colors: StageColors }): ReactNode {
  return (
    <div className="stage-fallback" role="img" aria-label="Low-poly Nexus geometric diagram">
      <div>
        <svg
          width="240"
          height="240"
          viewBox="0 0 240 240"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <polygon
            points="120,26 202,73 202,167 120,214 38,167 38,73"
            stroke={colors.ring}
            strokeWidth="1.5"
            fill="rgba(56, 189, 248, 0.06)"
          />
          <polygon
            points="120,56 176,88 176,152 120,184 64,152 64,88"
            stroke={colors.core}
            strokeWidth="2"
            fill="rgba(245, 158, 11, 0.14)"
          />
          <circle cx="120" cy="26" r="6" fill={colors.node} />
          <circle cx="202" cy="167" r="6" fill={colors.core} />
          <circle cx="38" cy="167" r="6" fill={colors.ring} />
        </svg>
        <p style={{ margin: '0.5rem 0 0', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>
          Static low-poly schematic active (WebGL disabled)
        </p>
      </div>
    </div>
  );
}

export function SpatialStage({
  activeAudience,
  animate,
  motionReason,
}: SpatialStageProps): ReactNode {
  const webglAvailable = useMemo(() => detectWebGLSupport(), []);
  const colors = AUDIENCE_PALETTE[activeAudience];
  const fallback = <ProceduralSvgFallback colors={colors} />;

  return (
    <section className="stage-panel" aria-label="3D procedural spatial stage">
      {webglAvailable ? (
        <WebGLStageBoundary fallback={fallback}>
          <Canvas
            frameloop={animate ? 'always' : 'demand'}
            dpr={[1, 1.5]}
            camera={{ position: [0, 0.4, 5.2], fov: 42 }}
            gl={{ antialias: true, powerPreference: 'low-power' }}
          >
            <ambientLight intensity={0.65} />
            <directionalLight position={[4, 6, 4]} intensity={1.3} color="#fff7ed" />
            <pointLight position={[-4, -3, 3]} intensity={0.7} color={colors.ring} />
            <ProceduralNexusRig colors={colors} animate={animate} />
          </Canvas>
        </WebGLStageBoundary>
      ) : (
        fallback
      )}

      <div className="stage-hud" data-testid="stage-motion-hud">
        <span>GEOMETRY: LOW-POLY PROCEDURAL (0 KB .GLB)</span>
        <span>MOTION: {motionReason.toUpperCase()}</span>
      </div>
    </section>
  );
}
