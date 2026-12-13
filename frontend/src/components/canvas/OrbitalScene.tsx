import { type ReactNode, useMemo, useRef } from 'react';
import type { CircleId } from '../../types/passport';
import { Canvas, type ThreeEvent, useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { Group, Mesh } from 'three';
import {
  CIRCLE_ORDER,
  type CircleNodeSpec,
  INTERACTUP_CIRCLES,
  type NodeGeometryKind,
} from '../../data/circles';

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

function useOrbit(animate: boolean) {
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

  return { orbitGroupRef, coreRef, ringPoints, nodePositions };
}
function OrbitNodes({
  selectedCircleId,
  hoveredCircleId,
  onSelectCircle,
  onHoverCircle,
  nodePositions,
}: OrbitalRigProps & Pick<ReturnType<typeof useOrbit>, 'nodePositions'>) {
  const handleNodeClick =
    (circleId: CircleId) =>
    (event: ThreeEvent<MouseEvent>): void => {
      event.stopPropagation();
      onSelectCircle(circleId);
    };

  return (
    <>
      {' '}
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
    </>
  );
}
function OrbitalNexusRig(props: OrbitalRigProps) {
  const { coreColor } = props;
  const { orbitGroupRef, coreRef, ringPoints, nodePositions } = useOrbit(props.animate);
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
        <OrbitNodes {...props} nodePositions={nodePositions} />
      </group>
    </group>
  );
}

export default function OrbitalScene({ hardware, ...rig }: OrbitalRigProps & { hardware: boolean }) {
  return (
    <Canvas
      frameloop={rig.animate ? 'always' : 'demand'}
      dpr={1}
      camera={{ position: [0, 1.35, 6.0], fov: 42 }}
      gl={{ antialias: hardware, powerPreference: 'low-power' }}
    >
      <ambientLight intensity={0.75} />
      <directionalLight position={[5, 6, 4]} intensity={1.4} color="#fff7ed" />
      <pointLight position={[-4, -3, 3]} intensity={0.8} color={rig.coreColor} />
      <OrbitalNexusRig {...rig} />
    </Canvas>
  );
}
