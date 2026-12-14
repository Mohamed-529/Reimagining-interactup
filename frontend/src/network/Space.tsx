import { useMemo, useLayoutEffect, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Line, Environment, Lightformer } from '@react-three/drei';
import { type InstancedMesh, Matrix4, MathUtils, Color, Vector3 } from 'three';
import { goals, type Goal } from './types';

interface Props {
  active: Goal;
  select: (g: Goal) => void;
  failed: () => void;
}
const coordinates = goals.map(
  (_, i) =>
    new Vector3(
      Math.sin((i * Math.PI) / 3) * 2.45,
      Math.cos((i * Math.PI) / 3) * 2,
      i % 2 === 0 ? 0.7 : -0.7,
    ),
);
const centre = new Vector3();
function Positions({ labels, failed }: { labels: RefObject<HTMLDivElement | null>; failed: () => void }) {
  const gl = useThree((s) => s.gl);
  const point = useMemo(() => new Vector3(), []);
  useLayoutEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextlost', failed);
    return () => {
      canvas.removeEventListener('webglcontextlost', failed);
    };
  }, [gl, failed]);
  // Labels are siblings of the canvas. Keep DOM ownership in React across context loss.
  useFrame(({ camera, size }) => {
    const layer = labels.current;
    if (!layer) return;
    for (let i = 0; i < layer.children.length; i++) {
      const el = layer.children.item(i);
      if (!(el instanceof HTMLElement)) continue;
      point.copy(coordinates[i] ?? centre);
      point.y -= i === coordinates.length ? 0.77 : 0.56;
      point.project(camera);
      const x = ((point.x + 1) * size.width) / 2;
      const y = ((1 - point.y) * size.height) / 2;
      el.style.transform = 'translate3d(' + String(x) + 'px,' + String(y) + 'px,0) translate(-50%,-50%)';
    }
  });
  return null;
}
function Focus({ active }: Readonly<{ active: Goal }>) {
  const target = coordinates[goals.indexOf(active)] ?? centre;
  const moving = useRef(false);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    moving.current = true;
    invalidate();
  }, [active, invalidate]);
  useFrame(({ camera, invalidate: next }, dt) => {
    if (!moving.current) return;
    const x = target.x * 0.68,
      y = target.y * 0.5;
    camera.position.x = MathUtils.damp(camera.position.x, x, 7, dt);
    camera.position.y = MathUtils.damp(camera.position.y, y, 7, dt);
    camera.position.z = MathUtils.damp(camera.position.z, 8, 7, dt);
    camera.lookAt(centre);
    moving.current = Math.abs(camera.position.x - x) + Math.abs(camera.position.y - y) > 0.005;
    if (moving.current) next();
  }, -0.5);
  return null;
}
function Nodes({ active, select }: Readonly<Props>) {
  const mesh = useRef<InstancedMesh>(null);
  const edges = useMemo(
    () => coordinates.flatMap((p, i) => [centre, p, coordinates[(i + 1) % goals.length] ?? centre, p]),
    [],
  );
  useLayoutEffect(() => {
    const instanced = mesh.current;
    if (!instanced) return;
    coordinates.forEach((p, i) => {
      const scale = goals[i] === active ? 1.35 : 1;
      instanced.setMatrixAt(i, new Matrix4().makeScale(scale, scale, scale).setPosition(p));
      instanced.setColorAt(i, new Color(goals[i] === active ? '#fff1ff' : '#946bff'));
    });
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
  }, [active]);
  return (
    <>
      <Focus active={active} />
      <Line points={[centre, coordinates[goals.indexOf(active)] ?? centre]} color="#fff" lineWidth={3} />
      <Line points={edges} segments color="#aa87ff" lineWidth={1.4} />
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, goals.length]}
        onClick={(e) => {
          const g = goals[e.instanceId ?? -1];
          if (g) select(g);
        }}
      >
        <sphereGeometry args={[0.23, 32, 24]} />
        <meshStandardMaterial metalness={0.3} roughness={0.21} />
      </instancedMesh>
      <mesh>
        <torusKnotGeometry args={[0.39, 0.125, 96, 12]} />
        <meshStandardMaterial color="#ae8fff" metalness={0.4} roughness={0.2} />
      </mesh>
    </>
  );
}
export default function Space(props: Readonly<Props>) {
  const labels = useRef<HTMLDivElement>(null);
  return (
    <div className="space">
      <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: [0, 0, 8], fov: 49 }}>
        <Positions labels={labels} failed={props.failed} />
        <directionalLight position={[4, 5, 3]} intensity={2.4} />
        <hemisphereLight intensity={0.8} />
        <pointLight color="#bcaaff" position={[-3, 2, -2]} intensity={15} />
        <Environment resolution={64} frames={1}>
          <Lightformer position={[1, 3, 2]} scale={4} intensity={4} />
        </Environment>
        <Nodes {...props} />
        <OrbitControls
          enablePan={false}
          enableDamping={false}
          enableZoom={false}
          minPolarAngle={1.15}
          maxPolarAngle={1.96}
          minAzimuthAngle={-0.45}
          maxAzimuthAngle={0.45}
        />
      </Canvas>
      <div className="projected" ref={labels}>
        {goals.map((g) => (
          <button
            key={g}
            className="space-link"
            aria-pressed={props.active === g}
            onClick={() => {
              props.select(g);
            }}
          >
            {g}
          </button>
        ))}
        <a className="space-link" href="/partners">
          Partners
        </a>
      </div>
    </div>
  );
}
