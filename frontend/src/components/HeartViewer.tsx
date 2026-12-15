import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { Environment, Lightformer, OrbitControls, useProgress } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Activity, Eye, EyeOff, Loader2, RotateCcw, Scan, SlidersHorizontal, Sparkles } from 'lucide-react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { PredictResponse, TargetName, VesselName } from '../types/api';
import { getRiskBarHex } from '../utils/riskColors';
import { AnatomicalHeart } from './heart/AnatomicalHeart';
import { CoronaryArtery } from './heart/CoronaryArtery';
import { createCoronaryBundles } from './heart/coronaryGeometry';
import { ProceduralHeart } from './heart/ProceduralHeart';

interface HeartViewerProps {
  prediction: PredictResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
  heartRateBpm: number;
  selectionNonce?: number;
  onOpenProfileDrawer: () => void;
  modifiedCount?: number;
  isDirty?: boolean;
  isPredicting?: boolean;
  onAnalyze?: () => void;
}

const DEFAULT_CAMERA_POS: [number, number, number] = [0.25, 0.14, 5.25];
const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, 0, 0];
const VESSEL_LIST: VesselName[] = ['LAD', 'LCX', 'RCA'];

interface CameraViewPreset {
  position: [number, number, number];
  target: [number, number, number];
}

const TARGET_CAMERA_PRESETS: Record<TargetName, CameraViewPreset> = {
  Cath: { position: DEFAULT_CAMERA_POS, target: DEFAULT_CAMERA_TARGET },
  LAD: { position: [0.55, 0.05, 4.9], target: [0.06, -0.08, 0] },
  LCX: { position: [4.05, 0.2, 2.55], target: [0.16, 0.02, 0] },
  RCA: { position: [-3.25, 0.12, 3.95], target: [-0.14, -0.02, 0] },
};

const TERRITORY_LABELS: Record<TargetName, string> = {
  Cath: 'Global Coronary Tree',
  LAD: 'LAD · Anterior Descending',
  LCX: 'LCX · Left Circumflex',
  RCA: 'RCA · Right Coronary',
};

class WebGLErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled via WebGL fallback panel
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

class ModelErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError?: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError?.();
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
  desiredTarget: THREE.Vector3;
  cameraMoveNonce: number;
}

function CameraRig({ desiredPosition, desiredTarget, cameraMoveNonce }: CameraRigProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const animatingRef = useRef(false);

  useEffect(() => {
    if (cameraMoveNonce > 0) {
      animatingRef.current = true;
    }
  }, [desiredPosition, desiredTarget, cameraMoveNonce]);

  useFrame((_, delta) => {
    if (!animatingRef.current) {
      return;
    }
    const alpha = 1 - Math.exp(-5.5 * delta);
    camera.position.lerp(desiredPosition, alpha);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTarget, alpha);
      controlsRef.current.update();
    }
    const posDone = camera.position.distanceTo(desiredPosition) < 0.025;
    const targetDone =
      !controlsRef.current || controlsRef.current.target.distanceTo(desiredTarget) < 0.025;
    if (posDone && targetDone) {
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
      minDistance={3.0}
      maxDistance={8.5}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI - 0.35}
      target={[0, 0, 0]}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

/**
 * Projects world-space 3D coronary label anchors onto clean floating pill badges every frame.
 */
function VesselLabelProjector({
  anchorsRef,
  labelRefs,
  showLabels,
}: {
  anchorsRef: MutableRefObject<Record<VesselName, THREE.Vector3>>;
  labelRefs: MutableRefObject<Record<VesselName, HTMLButtonElement | null>>;
  showLabels: boolean;
}) {
  const { camera, size } = useThree();
  const worldVec = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    if (!showLabels) {
      return;
    }
    const projected: Record<VesselName, { x: number; y: number; visible: boolean }> = {
      LAD: { x: 0, y: 0, visible: false },
      LCX: { x: 0, y: 0, visible: false },
      RCA: { x: 0, y: 0, visible: false },
    };

    for (const vessel of VESSEL_LIST) {
      const el = labelRefs.current[vessel];
      if (!el) {
        continue;
      }
      worldVec.copy(anchorsRef.current[vessel]);
      worldVec.project(camera);

      if (worldVec.z > 1) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const rawX = (worldVec.x * 0.5 + 0.5) * size.width;
      const rawY = (-worldVec.y * 0.5 + 0.5) * size.height;

      projected[vessel] = {
        x: Math.max(54, Math.min(size.width - 54, rawX)),
        y: Math.max(64, Math.min(size.height - 64, rawY)),
        visible: true,
      };
    }

    if (projected.LAD.visible && projected.LCX.visible) {
      const dx = projected.LCX.x - projected.LAD.x;
      const dy = projected.LCX.y - projected.LAD.y;
      if (Math.abs(dx) < 88 && Math.abs(dy) < 38) {
        const signX = dx >= 0 ? 1 : -1;
        projected.LCX.x = Math.min(size.width - 54, projected.LCX.x + signX * 26);
        projected.LAD.y = Math.min(size.height - 64, projected.LAD.y + 18);
        projected.LCX.y = Math.max(64, projected.LCX.y - 18);
      }
    }

    for (const vessel of VESSEL_LIST) {
      const el = labelRefs.current[vessel];
      const pt = projected[vessel];
      if (!el || !pt.visible) {
        continue;
      }
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(
        1,
      )}px, 0) translate(-50%, -50%)`;
    }
  });

  return null;
}

function ModelLoadingBadge() {
  const { active, progress } = useProgress();
  if (!active || progress >= 100) {
    return null;
  }
  return (
    <div className="pointer-events-none absolute left-1/2 top-16 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-[#09090b]/90 px-3 py-1 text-[11px] font-medium text-neutral-200 shadow-lg backdrop-blur-md">
      <Loader2 className="h-3 w-3 animate-spin text-white" />
      <span className="tabular-nums">Loading 3D mesh ({Math.round(progress)}%)</span>
    </div>
  );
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
      <div className="text-sm font-medium text-neutral-200">
        Interactive 2D Vessel Selection
      </div>
      <p className="max-w-sm text-xs text-neutral-400">
        WebGL is unavailable in this browser context. Choose a coronary territory below to inspect
        its stenosis risk and attributions.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {VESSEL_LIST.map((vessel) => {
          const prob = prediction?.vessels[vessel].probability ?? 0;
          return (
            <button
              key={vessel}
              type="button"
              onClick={() => onSelectTarget(vessel)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                selectedTarget === vessel
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-white/10 bg-[#18181b] text-neutral-300 hover:border-white/25'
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
  selectionNonce = 0,
  onOpenProfileDrawer,
  modifiedCount = 0,
  isDirty = false,
  isPredicting = false,
  onAnalyze,
}: HeartViewerProps) {
  const [pulseEnabled, setPulseEnabled] = useState(true);
  const [xrayMode, setXrayMode] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [hoveredVessel, setHoveredVessel] = useState<VesselName | null>(null);
  const [cameraMoveNonce, setCameraMoveNonce] = useState(0);
  const [overrideCamView, setOverrideCamView] = useState<CameraViewPreset | null>(null);
  const [usingFallbackMesh, setUsingFallbackMesh] = useState(false);

  const labelRefs = useRef<Record<VesselName, HTMLButtonElement | null>>({
    LAD: null,
    LCX: null,
    RCA: null,
  });

  const coronaryBundles = useMemo(() => createCoronaryBundles(), []);

  const anchorsRef = useRef<Record<VesselName, THREE.Vector3>>({
    LAD: coronaryBundles.LAD.labelAnchor.clone().add(new THREE.Vector3(0, -0.12, 0)),
    LCX: coronaryBundles.LCX.labelAnchor.clone().add(new THREE.Vector3(0, -0.12, 0)),
    RCA: coronaryBundles.RCA.labelAnchor.clone().add(new THREE.Vector3(0, -0.12, 0)),
  });

  const handleGlbAnchorsReady = useCallback(
    (glbLocalAnchors: Record<VesselName, THREE.Vector3>) => {
      anchorsRef.current = {
        LAD: glbLocalAnchors.LAD.clone().add(new THREE.Vector3(0, -0.06, 0)),
        LCX: glbLocalAnchors.LCX.clone().add(new THREE.Vector3(0, -0.06, 0)),
        RCA: glbLocalAnchors.RCA.clone().add(new THREE.Vector3(0, -0.06, 0)),
      };
      setUsingFallbackMesh(false);
    },
    [],
  );

  const isInitialMountRef = useRef(true);
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }
    setOverrideCamView(null);
    setCameraMoveNonce((n) => n + 1);
  }, [selectedTarget, selectionNonce]);

  const { desiredPosition, desiredTarget } = useMemo(() => {
    const view = overrideCamView ?? TARGET_CAMERA_PRESETS[selectedTarget];
    return {
      desiredPosition: new THREE.Vector3(...view.position),
      desiredTarget: new THREE.Vector3(...view.target),
    };
  }, [selectedTarget, overrideCamView]);

  const handleSelectVessel = (target: TargetName) => {
    setOverrideCamView(null);
    setCameraMoveNonce((n) => n + 1);
    onSelectTarget(target);
  };

  const handleCameraPreset = (preset: 'anterior' | 'LCX' | 'RCA' | 'reset') => {
    if (preset === 'anterior') {
      setOverrideCamView(TARGET_CAMERA_PRESETS.Cath);
      setCameraMoveNonce((n) => n + 1);
      return;
    }
    if (preset === 'reset') {
      setOverrideCamView(TARGET_CAMERA_PRESETS.Cath);
      setCameraMoveNonce((n) => n + 1);
      onSelectTarget('Cath');
      return;
    }
    setOverrideCamView(null);
    setCameraMoveNonce((n) => n + 1);
    onSelectTarget(preset);
  };

  const vesselSelectionActive = selectedTarget !== 'Cath';

  const proceduralFallback = (
    <ProceduralHeart
      pulseEnabled={pulseEnabled}
      xrayMode={xrayMode}
      bpm={heartRateBpm}
      onSelectOverall={() => handleSelectVessel('Cath')}
    >
      {VESSEL_LIST.map((vessel) => (
        <CoronaryArtery
          key={vessel}
          bundle={coronaryBundles[vessel]}
          prediction={prediction?.vessels[vessel]}
          isSelected={selectedTarget === vessel}
          dimmed={vesselSelectionActive && selectedTarget !== vessel}
          pulseEnabled={pulseEnabled}
          bpm={heartRateBpm}
          isHoveredExternal={hoveredVessel === vessel}
          onHoverChange={(isHov) => setHoveredVessel(isHov ? vessel : null)}
          onSelect={handleSelectVessel}
        />
      ))}
    </ProceduralHeart>
  );

  return (
    <div className="relative flex h-[560px] w-full flex-col overflow-hidden rounded-[24px] border border-white/[0.07] bg-[#0c0c0e]/74 shadow-[0_24px_60px_rgba(0,0,0,0.68)] backdrop-blur-md lg:h-full lg:min-h-[790px]">
      {/* Subtle Studio Radial Rim Glow behind 3D Heart (non-intrusive) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(255, 77, 36, 0.10) 0%, rgba(255, 255, 255, 0.03) 36%, rgba(12, 12, 14, 0) 70%)',
        }}
      />

      {/* Minimal Floating Top Controls */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-4">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#141416]/85 px-3 py-1.5 text-xs text-neutral-300 backdrop-blur-md">
          <span className="text-[12px] font-medium text-neutral-200">
            {TERRITORY_LABELS[selectedTarget]}
          </span>
          {usingFallbackMesh && (
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-neutral-400">
              Schematic
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPulseEnabled((v) => !v)}
            title="Toggle physiological heartbeat animation"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium backdrop-blur-md transition ${
              pulseEnabled
                ? 'border-white/15 bg-[#1a1a1d]/90 text-white'
                : 'border-white/[0.08] bg-[#141416]/75 text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span className="tabular-nums">{Math.round(heartRateBpm)} bpm</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            title="Toggle vessel annotations"
            aria-label="Toggle vessel annotations"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#141416]/80 text-neutral-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          >
            {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Non-blocking 3D asset progress pill while GLB streams */}
      <ModelLoadingBadge />

      {/* Three.js / React Three Fiber Canvas */}
      <div className="relative z-[1] min-h-0 flex-1 w-full">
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
            gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
            onPointerMissed={() => handleSelectVessel('Cath')}
          >
            {/* Studio neutral + warm key lighting for high-contrast obsidian framing */}
            <ambientLight intensity={0.48} />
            <hemisphereLight args={['#f4f4f5', '#18181b', 0.45]} />
            <directionalLight position={[4, 5, 5]} intensity={1.45} color="#fff7ed" />
            <directionalLight position={[-4, 2, -3]} intensity={0.85} color="#e4e4e7" />

            <Environment resolution={128}>
              <Lightformer
                form="rect"
                intensity={1.7}
                position={[3, 4, 4]}
                scale={[5, 5, 1]}
                target={[0, 0, 0]}
              />
              <Lightformer
                form="rect"
                intensity={1.05}
                color="#ff785a"
                position={[-4, 1, -2]}
                scale={[4, 4, 1]}
                target={[0, 0, 0]}
              />
            </Environment>

            <ModelErrorBoundary
              fallback={proceduralFallback}
              onError={() => setUsingFallbackMesh(true)}
            >
              <Suspense fallback={proceduralFallback}>
                <AnatomicalHeart
                  prediction={prediction}
                  selectedTarget={selectedTarget}
                  hoveredVessel={hoveredVessel}
                  pulseEnabled={pulseEnabled}
                  xrayMode={xrayMode}
                  bpm={heartRateBpm}
                  onHoverVessel={setHoveredVessel}
                  onSelectTarget={handleSelectVessel}
                  onAnchorsReady={handleGlbAnchorsReady}
                />
              </Suspense>
            </ModelErrorBoundary>

            <VesselLabelProjector
              anchorsRef={anchorsRef}
              labelRefs={labelRefs}
              showLabels={showLabels}
            />
            <CameraRig
              desiredPosition={desiredPosition}
              desiredTarget={desiredTarget}
              cameraMoveNonce={cameraMoveNonce}
            />
          </Canvas>
        </WebGLErrorBoundary>

        {/* Minimal 3D-Projected Floating Artery Callout Pills */}
        {showLabels && (
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {VESSEL_LIST.map((vessel) => {
              const pred = prediction?.vessels[vessel];
              const isSelected = selectedTarget === vessel;
              const isHovered = hoveredVessel === vessel;
              const isDimmed = vesselSelectionActive && !isSelected && !isHovered;
              const prob = pred?.probability ?? 0;
              const tier = pred?.risk_tier ?? 'low';
              const dotColor = getRiskBarHex(tier);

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
                  className={`absolute flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-left shadow-lg backdrop-blur-md transition-all ${
                    isSelected
                      ? 'border-white bg-white text-zinc-950'
                      : isHovered
                        ? 'border-white/40 bg-[#18181b]/95 text-white'
                        : isDimmed
                          ? 'border-white/[0.06] bg-[#09090b]/55 text-neutral-500'
                          : 'border-white/15 bg-[#09090b]/90 text-neutral-100 hover:border-white/35'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span className="text-[11px] font-semibold tracking-tight">{vessel}</span>
                  {pred && (
                    <span
                      className={`tabular-nums text-[10px] font-medium ${
                        isSelected ? 'text-zinc-700' : 'text-neutral-300'
                      }`}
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

      {/* Clean Bottom Interaction Controls + Pure-White CTA Pill (matching Ref Image 5) */}
      <div className="relative z-20 flex flex-col items-center gap-3 px-4 pb-5 pt-2">
        {/* Compact Angle & X-Ray Pill Strip */}
        <div className="flex flex-wrap items-center justify-center gap-1 rounded-full border border-white/[0.08] bg-[#141416]/85 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => handleCameraPreset('anterior')}
            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
              selectedTarget === 'Cath' || selectedTarget === 'LAD'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-100'
            }`}
          >
            Anterior
          </button>
          <button
            type="button"
            onClick={() => handleCameraPreset('LCX')}
            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
              selectedTarget === 'LCX'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-100'
            }`}
          >
            LCX
          </button>
          <button
            type="button"
            onClick={() => handleCameraPreset('RCA')}
            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
              selectedTarget === 'RCA'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-100'
            }`}
          >
            RCA
          </button>
          <button
            type="button"
            onClick={() => setXrayMode((v) => !v)}
            aria-pressed={xrayMode}
            title="Toggle translucent myocardium glass mode"
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition ${
              xrayMode
                ? 'bg-white text-zinc-950'
                : 'text-neutral-400 hover:text-neutral-100'
            }`}
          >
            <Scan className="h-3 w-3" />
            <span>X-Ray</span>
          </button>
          <button
            type="button"
            onClick={() => handleCameraPreset('reset')}
            title="Reset framing & select Overall CAD"
            aria-label="Reset camera framing"
            className="flex h-6 w-6 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        {/* Hero Pure-White CTA Pill (matching "AI analytics" pill in Ref Image 5) */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onOpenProfileDrawer}
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 shadow-[0_10px_28px_rgba(255,255,255,0.16)] transition hover:scale-[1.02] hover:bg-neutral-100 active:scale-[0.99]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Patient Profile</span>
            <span className="tabular-nums rounded-full bg-zinc-900/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
              {modifiedCount > 0 ? `${modifiedCount} edited` : '54'}
            </span>
          </button>

          {isDirty && onAnalyze && (
            <button
              type="button"
              onClick={onAnalyze}
              disabled={isPredicting}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#ff4d24] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:bg-[#ff5f3b] disabled:opacity-60"
            >
              {isPredicting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{isPredicting ? 'Analyzing...' : 'Analyze Risk'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
