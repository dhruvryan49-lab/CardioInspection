import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { ApiError, fetchHealth, fetchSchema, predictRisk } from './api/client';
import { DisclaimerBanner } from './components/DisclaimerBanner';
import { HeartViewer } from './components/HeartViewer';
import {
  isFeatureModified,
  PatientInputPanel,
  type PresetKind,
} from './components/PatientInputPanel';
import { RiskSummaryCards } from './components/RiskSummaryCards';
import { ShapChart } from './components/ShapChart';
import { FluxCanvas } from './components/ui/FluxCanvas';
import {
  buildDefaultPatient,
  HIGH_RISK_OVERRIDES,
  LOW_RISK_OVERRIDES,
} from './data/samplePatients';
import type {
  HealthResponse,
  PatientFeatureValue,
  PatientPayload,
  PredictResponse,
  SchemaResponse,
  TargetName,
} from './types/api';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [schema, setSchema] = useState<SchemaResponse | null>(null);
  const [formValues, setFormValues] = useState<PatientPayload>({});
  const [prediction, setPrediction] = useState<PredictResponse | null>(null);
  const [frozenBaselinePrediction, setFrozenBaselinePrediction] =
    useState<PredictResponse | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<TargetName>('Cath');
  const [selectionNonce, setSelectionNonce] = useState(0);
  const [presetRevision, setPresetRevision] = useState(0);
  const [activePreset, setActivePreset] = useState<PresetKind>('median');
  const [isDirty, setIsDirty] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [fluxResetNonce, setFluxResetNonce] = useState(0);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isSlowWarmup, setIsSlowWarmup] = useState(false);
  const [isPredicting, setIsPredicting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runPrediction = useCallback(
    async (
      payload: PatientPayload,
      activeSchema: SchemaResponse,
      options?: { freezeAsBaseline?: boolean },
    ) => {
      setIsPredicting(true);
      setErrorMessage(null);
      try {
        const result = await predictRisk(payload, activeSchema.feature_names);
        setPrediction(result);
        if (options?.freezeAsBaseline) {
          setFrozenBaselinePrediction(result);
        }
        setIsDirty(false);
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? `API Error (${err.status}): ${err.detail}`
            : err instanceof Error
              ? err.message
              : 'Prediction request failed.';
        setErrorMessage(msg);
      } finally {
        setIsPredicting(false);
      }
    },
    [],
  );

  const bootstrapApp = useCallback(async () => {
    setIsBootstrapping(true);
    setIsSlowWarmup(false);
    setErrorMessage(null);
    const slowTimer = window.setTimeout(() => {
      setIsSlowWarmup(true);
    }, 3000);

    try {
      const [healthRes, schemaRes] = await Promise.all([fetchHealth(), fetchSchema()]);
      window.clearTimeout(slowTimer);
      setIsSlowWarmup(false);
      setHealth(healthRes);
      setSchema(schemaRes);
      const defaults = buildDefaultPatient(schemaRes);
      setFormValues(defaults);
      setActivePreset('median');
      setPresetRevision((r) => r + 1);
      setIsBootstrapping(false);
      await runPrediction(defaults, schemaRes, { freezeAsBaseline: true });
    } catch (err) {
      window.clearTimeout(slowTimer);
      setIsSlowWarmup(false);
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reach FastAPI inference backend.';
      setErrorMessage(
        `Backend connection failed: ${msg}. Ensure the FastAPI inference API is reachable.`,
      );
      setIsBootstrapping(false);
    }
  }, [runPrediction]);

  useEffect(() => {
    void bootstrapApp();
  }, [bootstrapApp]);

  // Allow Escape key to close the Slide-Over Clinical Profile Drawer
  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  const handleSelectTarget = useCallback((target: TargetName) => {
    setSelectedTarget(target);
    setSelectionNonce((n) => n + 1);
  }, []);

  const handleChangeFeature = (name: string, value: PatientFeatureValue) => {
    if (formValues[name] === value) {
      return;
    }
    setFormValues((prev) => ({ ...prev, [name]: value }));
    setActivePreset('custom');
    setIsDirty(true);
  };

  const handleApplyPreset = (preset: 'high' | 'low' | 'median') => {
    if (!schema) {
      return;
    }
    const base = buildDefaultPatient(schema);
    const nextValues: PatientPayload =
      preset === 'high'
        ? { ...base, ...HIGH_RISK_OVERRIDES }
        : preset === 'low'
          ? { ...base, ...LOW_RISK_OVERRIDES }
          : base;

    setFormValues(nextValues);
    setActivePreset(preset);
    setPresetRevision((r) => r + 1);
    setIsDirty(true);
    void runPrediction(nextValues, schema);
  };

  const handleSubmit = () => {
    if (!schema) {
      return;
    }
    void runPrediction(formValues, schema);
  };

  const modifiedCount = useMemo(() => {
    if (!schema) {
      return 0;
    }
    let count = 0;
    for (const name of schema.feature_names) {
      if (isFeatureModified(schema.features[name], formValues[name])) {
        count += 1;
      }
    }
    return count;
  }, [schema, formValues]);

  const heartRateBpm =
    typeof formValues.PR === 'number' && Number.isFinite(formValues.PR)
      ? formValues.PR
      : 70;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#050506] text-neutral-100">
      {/* Interactive GLSL Flux Contour Background */}
      <FluxCanvas resetNonce={fluxResetNonce} />

      {/* Minimal Floating Top Controls */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="text-lg font-medium tracking-tight text-white">
            CardioInspection
          </span>
          {!health && !isBootstrapping && (
            <button
              type="button"
              onClick={() => void bootstrapApp()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#141416]/85 px-3 py-1 text-xs text-neutral-200 backdrop-blur-md transition hover:border-white/35"
            >
              <RefreshCw className="h-3 w-3" />
              Reconnect
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#111112]/85 p-1 backdrop-blur-md">
            {(
              [
                { id: 'median', label: 'Median' },
                { id: 'low', label: 'Low Risk' },
                { id: 'high', label: 'High Risk' },
              ] as const
            ).map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.id)}
                  className={`rounded-full px-3.5 py-1 text-[13px] font-medium transition ${
                    active
                      ? 'bg-white text-zinc-950'
                      : 'text-neutral-400 hover:text-neutral-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFluxResetNonce((n) => n + 1)}
            title="Re-seed interactive Flux contour field"
            aria-label="Reset interactive background"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.08] bg-[#141416]/85 text-neutral-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Subtle Cold-Start Status Notice when /schema takes >3s */}
      {isBootstrapping && isSlowWarmup && !errorMessage && (
        <div className="relative z-10 mx-auto mt-2 w-full max-w-[1440px] px-4 sm:px-6">
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#111112]/90 px-4 py-2.5 text-xs text-neutral-200 backdrop-blur-md">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-neutral-300" />
            <span>
              Waking up inference API (cold start &gt; 3s) &mdash; loading clinical schema and SHAP models...
            </span>
          </div>
        </div>
      )}

      {/* Error Alert Banner */}
      {errorMessage && (
        <div className="relative z-10 mx-auto mt-2 w-full max-w-[1440px] px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#ff4d24]/40 bg-[#ff4d24]/10 px-4 py-2.5 text-xs text-neutral-100 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff4d24]" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => void bootstrapApp()}
              className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-neutral-200"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Main Spatial Bento Workspace */}
      <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6">
        {isBootstrapping || !schema ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="h-[560px] animate-pulse rounded-[24px] border border-white/[0.06] bg-[#111112]/80 lg:col-span-5 lg:h-[790px]" />
            <div className="flex flex-col gap-4 lg:col-span-7">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="h-[310px] animate-pulse rounded-[22px] border border-white/[0.06] bg-[#111112]/80" />
                <div className="h-[310px] animate-pulse rounded-[22px] border border-white/[0.06] bg-[#111112]/80" />
              </div>
              <div className="h-[460px] animate-pulse rounded-[22px] border border-white/[0.06] bg-[#111112]/80" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
            {/* Left Hero Bento Card: Interactive 3D Heart + Pure-White Profile CTA */}
            <section className="lg:col-span-5">
              <HeartViewer
                prediction={prediction}
                selectedTarget={selectedTarget}
                onSelectTarget={handleSelectTarget}
                heartRateBpm={heartRateBpm}
                selectionNonce={selectionNonce}
                onOpenProfileDrawer={() => setDrawerOpen(true)}
                modifiedCount={modifiedCount}
                isDirty={isDirty}
                isPredicting={isPredicting}
                onAnalyze={handleSubmit}
              />
            </section>

            {/* Right Bento Grid: Concentric Gauge, Coral Deviation & SHAP Capsule Chart */}
            <section className="flex flex-col gap-4 lg:col-span-7">
              <RiskSummaryCards
                prediction={prediction}
                baselinePrediction={frozenBaselinePrediction}
                schema={schema}
                selectedTarget={selectedTarget}
                onSelectTarget={handleSelectTarget}
              />

              <ShapChart
                prediction={prediction}
                schema={schema}
                selectedTarget={selectedTarget}
                onSelectTarget={handleSelectTarget}
              />
            </section>
          </div>
        )}
      </main>

      {/* Slide-Over Clinical Profile Drawer (54 Schema Features) */}
      {schema && drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-start"
          role="dialog"
          aria-modal="true"
          aria-label="Patient Clinical Profile"
        >
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
          />
          <aside className="relative z-10 h-full w-full max-w-[540px] border-r border-white/[0.08] bg-[#0e0e10] shadow-2xl">
            <PatientInputPanel
              schema={schema}
              values={formValues}
              onChangeFeature={handleChangeFeature}
              onApplyPreset={handleApplyPreset}
              onSubmit={handleSubmit}
              onClose={() => setDrawerOpen(false)}
              isPredicting={isPredicting}
              isDirty={isDirty}
              activePreset={activePreset}
              presetRevision={presetRevision}
            />
          </aside>
        </div>
      )}

      {/* Unobtrusive Clinical Safety Footer */}
      <DisclaimerBanner disclaimer={prediction?.disclaimer} />
    </div>
  );
}
