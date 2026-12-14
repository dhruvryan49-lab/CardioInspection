import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, HeartPulse, RefreshCw, Server } from 'lucide-react';
import { ApiError, fetchHealth, fetchSchema, predictRisk } from './api/client';
import { DisclaimerBanner } from './components/DisclaimerBanner';
import { HeartViewer } from './components/HeartViewer';
import { PatientInputPanel, type PresetKind } from './components/PatientInputPanel';
import { RiskSummaryCards } from './components/RiskSummaryCards';
import { ShapChart } from './components/ShapChart';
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
  const [selectedTarget, setSelectedTarget] = useState<TargetName>('Cath');
  const [activePreset, setActivePreset] = useState<PresetKind>('median');
  const [isDirty, setIsDirty] = useState(false);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isPredicting, setIsPredicting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runPrediction = useCallback(
    async (payload: PatientPayload, activeSchema: SchemaResponse) => {
      setIsPredicting(true);
      setErrorMessage(null);
      try {
        const result = await predictRisk(payload, activeSchema.feature_names);
        setPrediction(result);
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
    setErrorMessage(null);
    try {
      const [healthRes, schemaRes] = await Promise.all([fetchHealth(), fetchSchema()]);
      setHealth(healthRes);
      setSchema(schemaRes);
      const defaults = buildDefaultPatient(schemaRes);
      setFormValues(defaults);
      setActivePreset('median');
      setIsBootstrapping(false);
      await runPrediction(defaults, schemaRes);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reach FastAPI inference backend.';
      setErrorMessage(
        `Backend connection failed: ${msg}. Ensure FastAPI is running on port 8000.`,
      );
      setIsBootstrapping(false);
    }
  }, [runPrediction]);

  useEffect(() => {
    void bootstrapApp();
  }, [bootstrapApp]);

  const handleChangeFeature = (name: string, value: PatientFeatureValue) => {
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
    setIsDirty(true);
    void runPrediction(nextValues, schema);
  };

  const handleSubmit = () => {
    if (!schema) {
      return;
    }
    void runPrediction(formValues, schema);
  };

  const heartRateBpm =
    typeof formValues.PR === 'number' && Number.isFinite(formValues.PR)
      ? formValues.PR
      : 70;

  return (
    <div className="flex min-h-screen flex-col bg-[#060a13] text-slate-100">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/90 bg-slate-950/90 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/15 text-sky-400">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-50">
                CardioInspection
              </h1>
              <p className="text-[11px] text-slate-400">
                CAD &amp; Vessel-Specific Coronary Risk Visualization + SHAP Explainability
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {health ? (
              <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200">
                <Server className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-medium uppercase">{health.model_type}</span>
                <span className="text-emerald-400/70">&bull;</span>
                <span className="tabular-nums">{health.n_features} features</span>
                <span className="text-emerald-400/70">&bull;</span>
                <span>{health.targets.join(' / ')}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void bootstrapApp()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reconnect API
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Persistent Clinical Safety Disclaimer */}
      <DisclaimerBanner disclaimer={prediction?.disclaimer} />

      {/* Error Alert Banner */}
      {errorMessage && (
        <div className="mx-auto mt-3 w-full max-w-[1600px] px-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => void bootstrapApp()}
              className="rounded border border-red-400/40 bg-red-500/20 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-500/30"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Grid */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4">
        {isBootstrapping || !schema ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="h-[540px] animate-pulse rounded-xl border border-slate-800 bg-slate-900/50 lg:col-span-4 xl:col-span-3" />
            <div className="h-[540px] animate-pulse rounded-xl border border-slate-800 bg-slate-900/50 lg:col-span-8 xl:col-span-5" />
            <div className="h-[540px] animate-pulse rounded-xl border border-slate-800 bg-slate-900/50 lg:col-span-12 xl:col-span-4" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* Left Sidebar: 54-Feature Patient Form */}
            <section className="lg:col-span-4 xl:col-span-3">
              <PatientInputPanel
                schema={schema}
                values={formValues}
                onChangeFeature={handleChangeFeature}
                onApplyPreset={handleApplyPreset}
                onSubmit={handleSubmit}
                isPredicting={isPredicting}
                isDirty={isDirty}
                activePreset={activePreset}
              />
            </section>

            {/* Center & Right Clinical Dashboard */}
            <section className="space-y-4 lg:col-span-8 xl:col-span-9">
              <RiskSummaryCards
                prediction={prediction}
                schema={schema}
                selectedTarget={selectedTarget}
                onSelectTarget={setSelectedTarget}
              />

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="xl:col-span-7">
                  <HeartViewer
                    prediction={prediction}
                    selectedTarget={selectedTarget}
                    onSelectTarget={setSelectedTarget}
                    heartRateBpm={heartRateBpm}
                  />
                </div>

                <div className="xl:col-span-5">
                  <ShapChart
                    prediction={prediction}
                    schema={schema}
                    selectedTarget={selectedTarget}
                    onSelectTarget={setSelectedTarget}
                  />
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
