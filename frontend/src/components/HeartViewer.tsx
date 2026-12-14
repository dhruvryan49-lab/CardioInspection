import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Activity, Eye, EyeOff, RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { PredictResponse, TargetName, VesselName } from '../types/api';
import { getRiskTierBadgeClasses } from '../utils/riskColors';
import { CoronaryArtery } from './heart/CoronaryArtery';
import { createCoronaryBundles, type VesselCurveBundle } from './heart/coronaryGeometry';
import { ProceduralHeart } from './heart/ProceduralHeart';

interface HeartViewerProps {
  prediction: PredictResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
  heartRateBpm: number;
}

const DEFAULT_CAMERA_POS: [number, number, number] = [0.25, 0.18, 5.55];
const VESSEL_LIST: VesselName[] = ['LAD', 'LCX', 'RCA'];

class WebGLErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled cleanly via WebGL fallback panel
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface CameraRigProps {
  desiredPosition: THREE.Vector3;
  cameraMoveNonce: number;
}

function CameraRig({ desiredPosition, cameraMoveNonce }: CameraRigProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const animatingRef = useRef(false);

  useEffect(() => {
    if (cameraMoveNonce > 0) {
      animatingRef.current = true;
    }
  }, [desiredPosition, cameraMoveNonce]);

  useFrame((_, delta) => {
    if (!animatingRef.current) {
      return;
    }
    const alpha = 1 - Math.exp(-5.5 * delta);
    camera.position.lerp(desiredPosition, alpha);
    if (controlsRef.current) {
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(desiredPosition) < 0.03) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.06}
      minDistance={3.2}
      maxDistance={8.5}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI - 0.35}
      target={[0, 0.05, 0]}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

/**
 * Projects 3D coronary label anchors onto native HUD badge elements every frame,
 * avoiding nested createRoot portal instability in React 19 StrictMode and preventing
 * distanceFactor distortion or edge clipping.
 */
function VesselLabelProjector({
  bundles,
  labelRefs,
  showLabels,
}: {
  bundles: Record<VesselName, VesselCurveBundle>;
  labelRefs: MutableRefObject<Record<VesselName, HTMLButtonElement | null>>;
  showLabels: boolean;
}) {
  const { camera, size } = useThree();
  const worldVec = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    if (!showLabels) {
      return;
    }
    for (const vessel of VESSEL_LIST) {
      const el = labelRefs.current[vessel];
      if (!el) {
        continue;
      }
      // Match ProceduralHeart's [0, -0.12, 0] group offset
      worldVec.copy(bundles[vessel].labelAnchor);
      worldVec.y -= 0.12;
      worldVec.project(camera);

      // Hide only if strictly behind camera frustum
      if (worldVec.z > 1) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const rawX = (worldVec.x * 0.5 + 0.5) * size.width;
      const rawY = (-worldVec.y * 0.5 + 0.5) * size.height;

      // Clamp cleanly inside viewport HUD safe-area
      const clampedX = Math.max(54, Math.min(size.width - 54, rawX));
      const clampedY = Math.max(82, Math.min(size.height - 62, rawY));

      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(
        1,
      )}px, 0) translate(-50%, -50%)`;
    }
  });

  return null;
}

function WebGLFallback({
  prediction,
  selectedTarget,
  onSelectTarget,
}: {
  prediction: PredictResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
}) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="text-sm font-semibold text-slate-200">
        Interactive 2D Vessel Risk Fallback
      </div>
      <p className="max-w-sm text-xs text-slate-400">
        WebGL rendering is unavailable in this browser context. Select a coronary territory below
        to inspect its risk and SHAP drivers.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {VESSEL_LIST.map((vessel) => {
          const prob = prediction?.vessels[vessel].probability ?? 0;
          return (
            <button
              key={vessel}
              type="button"
              onClick={() => onSelectTarget(vessel)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                selectedTarget === vessel
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              {vessel}: {prediction ? `${(prob * 100).toFixed(1)}%` : '—'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function HeartViewer({
  prediction,
  selectedTarget,
  onSelectTarget,
  heartRateBpm,
}: HeartViewerProps) {
  const [pulseEnabled, setPulseEnabled] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [hoveredVessel, setHoveredVessel] = useState<VesselName | null>(null);
  const [cameraMoveNonce, setCameraMoveNonce] = useState(0);
  const [overrideCamPos, setOverrideCamPos] = useState<[number, number, number] | null>(null);

  const labelRefs = useRef<Record<VesselName, HTMLButtonElement | null>>({
    LAD: null,
    LCX: null,
    RCA: null,
  });

  const coronaryBundles = useMemo(() => createCoronaryBundles(), []);

  const desiredPosition = useMemo(() => {
    if (overrideCamPos) {
      return new THREE.Vector3(...overrideCamPos);
    }
    if (selectedTarget === 'LAD' || selectedTarget === 'LCX' || selectedTarget === 'RCA') {
      return new THREE.Vector3(...coronaryBundles[selectedTarget].cameraPosition);
    }
    return new THREE.Vector3(...DEFAULT_CAMERA_POS);
  }, [selectedTarget, coronaryBundles, overrideCamPos]);

  const handleSelectVessel = (target: TargetName) => {
    setOverrideCamPos(null);
    setCameraMoveNonce((n) => n + 1);
    onSelectTarget(target);
  };

  const handleResetView = () => {
    setOverrideCamPos(DEFAULT_CAMERA_POS);
    setCameraMoveNonce((n) => n + 1);
    onSelectTarget('Cath');
  };

  const activeTerritoryNote =
    selectedTarget === 'LAD' || selectedTarget === 'LCX' || selectedTarget === 'RCA'
      ? `${coronaryBundles[selectedTarget].fullName} — ${coronaryBundles[selectedTarget].territoryNote}`
      : 'Schematic vessel coloring reflects model-estimated territory risk. Click an artery to focus SHAP.';

  return (
    <div className="relative flex h-[460px] w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-b from-[#0b1222] via-[#080d1a] to-[#060912] shadow-xl lg:h-[520px]">
      {/* Top Viewport Controls */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3">
        <div className="pointer-events-auto max-w-[66%] rounded-lg border border-slate-800/90 bg-slate-950/75 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
            <span className="text-xs font-semibold tracking-wide text-slate-100">
              3D Coronary Anatomy Map
            </span>
          </div>
          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{activeTerritoryNote}</p>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setPulseEnabled((v) => !v)}
            title="Toggle physiological heartbeat pulse"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md transition ${
              pulseEnabled
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span className="tabular-nums">{Math.round(heartRateBpm)} bpm</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            title="Toggle 3D vessel labels"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md transition hover:border-slate-500"
          >
            {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>Labels</span>
          </button>

          <button
            type="button"
            onClick={handleResetView}
            title="Reset camera framing & select Overall CAD"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md transition hover:border-slate-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Three.js / React Three Fiber Canvas */}
      <div className="relative h-full w-full">
        <WebGLErrorBoundary
          fallback={
            <WebGLFallback
              prediction={prediction}
              selectedTarget={selectedTarget}
              onSelectTarget={handleSelectVessel}
            />
          }
        >
          <Canvas
            dpr={[1, 2]}
            camera={{ position: DEFAULT_CAMERA_POS, fov: 38, near: 0.1, far: 40 }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            onPointerMissed={() => handleSelectVessel('Cath')}
          >
            <color attach="background" args={['#070c17']} />
            <fog attach="fog" args={['#070c17', 8.5, 18]} />

            {/* Lightweight procedural 3-point + Lightformer studio lighting */}
            <ambientLight intensity={0.44} />
            <hemisphereLight args={['#cbd5e1', '#1e1b2e', 0.45]} />
            <directionalLight position={[4, 5, 5]} intensity={1.35} color="#fff7ed" />
            <directionalLight position={[-4, 2, -3]} intensity={0.85} color="#7dd3fc" />

            <Environment resolution={128}>
              <Lightformer
                form="rect"
                intensity={1.6}
                position={[3, 4, 4]}
                scale={[5, 5, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="rect"
                intensity={1.1}
                color="#38bdf8"
                position={[-4, 1, -2]}
                scale={[4, 4, 1]}
                target={[0, 0, 0]}
              />
            </Environment>

            <Suspense fallback={null}>
              <ProceduralHeart
                pulseEnabled={pulseEnabled}
                bpm={heartRateBpm}
                onSelectOverall={() => handleSelectVessel('Cath')}
              >
                {VESSEL_LIST.map((vessel) => (
                  <CoronaryArtery
                    key={vessel}
                    bundle={coronaryBundles[vessel]}
                    prediction={prediction?.vessels[vessel]}
                    isSelected={selectedTarget === vessel}
                    isHoveredExternal={hoveredVessel === vessel}
                    onHoverChange={(isHov) => setHoveredVessel(isHov ? vessel : null)}
                    onSelect={handleSelectVessel}
                  />
                ))}
              </ProceduralHeart>
            </Suspense>

            <VesselLabelProjector
              bundles={coronaryBundles}
              labelRefs={labelRefs}
              showLabels={showLabels}
            />
            <CameraRig desiredPosition={desiredPosition} cameraMoveNonce={cameraMoveNonce} />
          </Canvas>
        </WebGLErrorBoundary>

        {/* Crisp 3D-Projected Native Vessel Labels */}
        {showLabels && (
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {VESSEL_LIST.map((vessel) => {
              const pred = prediction?.vessels[vessel];
              const isSelected = selectedTarget === vessel;
              const isHovered = hoveredVessel === vessel;
              const prob = pred?.probability ?? 0;
              const tier = pred?.risk_tier ?? 'low';

              return (
                <button
                  key={vessel}
                  ref={(el) => {
                    labelRefs.current[vessel] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setHoveredVessel(vessel)}
                  onMouseLeave={() => setHoveredVessel(null)}
                  onClick={() => handleSelectVessel(vessel)}
                  style={{ opacity: 0, left: 0, top: 0 }}
                  className={`absolute flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left shadow-lg backdrop-blur-md transition-colors ${
                    isSelected
                      ? 'border-sky-400 bg-slate-900/95 ring-2 ring-sky-400/40'
                      : isHovered
                        ? 'border-slate-500 bg-slate-900/95'
                        : 'border-slate-700/90 bg-slate-950/85 hover:border-slate-500'
                  }`}
                >
                  <span className="text-[11px] font-bold tracking-wide text-slate-100">
                    {vessel}
                  </span>
                  {pred && (
                    <span
                      className={`tabular-nums rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${getRiskTierBadgeClasses(
                        tier,
                      )}`}
                    >
                      {(prob * 100).toFixed(0)}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Legend Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-slate-800/90 bg-slate-950/80 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur-md">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Low (&lt;30%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Moderate (30–69%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            High (&ge;70%)
          </span>
        </div>

        <div className="pointer-events-auto rounded-lg border border-slate-800/90 bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-slate-400 backdrop-blur-md">
          Drag to orbit &bull; Scroll to zoom &bull; Click artery to inspect
        </div>
      </div>
    </div>
  );
}
