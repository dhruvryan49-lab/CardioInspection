import { useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CLINICAL_GROUPS,
  FEATURE_UI_HINTS,
  getFeatureLabel,
  type ClinicalGroupConfig,
} from '../data/featureGroups';
import type {
  FeatureSpec,
  PatientFeatureValue,
  PatientPayload,
  SchemaResponse,
} from '../types/api';

export type PresetKind = 'high' | 'low' | 'median' | 'custom';

interface PatientInputPanelProps {
  schema: SchemaResponse;
  values: PatientPayload;
  onChangeFeature: (name: string, value: PatientFeatureValue) => void;
  onApplyPreset: (preset: 'high' | 'low' | 'median') => void;
  onSubmit: () => void;
  isPredicting: boolean;
  isDirty: boolean;
  activePreset: PresetKind;
}

function formatCategoryOption(featureName: string, category: string): string {
  if (category === 'N') {
    return featureName === 'VHD' ? 'None' : 'No (N)';
  }
  if (category === 'Y') {
    return 'Yes (Y)';
  }
  if (category === 'mild') {
    return 'Mild';
  }
  return category;
}

function FeatureControl({
  name,
  spec,
  value,
  onChange,
}: {
  name: string;
  spec: FeatureSpec;
  value: PatientFeatureValue | undefined;
  onChange: (val: PatientFeatureValue) => void;
}) {
  const hint = FEATURE_UI_HINTS[name];
  const label = getFeatureLabel(name);

  if (spec.dtype === 'categorical') {
    const current = String(value ?? spec.mode);
    return (
      <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-200">{label}</label>
          <span className="text-[10px] text-slate-500">{name}</span>
        </div>
        <div className="grid grid-flow-col auto-cols-fr gap-1">
          {spec.categories.map((cat) => {
            const active = current === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onChange(cat)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700/80 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {formatCategoryOption(name, cat)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Numerical features
  const numericValue =
    typeof value === 'number' && Number.isFinite(value) ? value : spec.median;
  const kind = hint?.numericKind;

  if (kind === 'binary') {
    const isOne = Math.round(numericValue) === 1;
    return (
      <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-200">{label}</span>
          <span className="text-[10px] text-slate-500">{name}</span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onChange(0)}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              !isOne
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-slate-700/80 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
            }`}
          >
            No (0)
          </button>
          <button
            type="button"
            onClick={() => onChange(1)}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              isOne
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-slate-700/80 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
            }`}
          >
            Yes (1)
          </button>
        </div>
      </div>
    );
  }

  if (kind === 'ordinal') {
    const steps: number[] = [];
    for (let v = Math.round(spec.min); v <= Math.round(spec.max); v += 1) {
      steps.push(v);
    }
    return (
      <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-200">{label}</span>
          <span className="tabular-nums text-[10px] text-slate-500">
            {spec.min}–{spec.max}
          </span>
        </div>
        <div className="grid grid-flow-col auto-cols-fr gap-1">
          {steps.map((stepVal) => {
            const active = Math.round(numericValue) === stepVal;
            return (
              <button
                key={stepVal}
                type="button"
                onClick={() => onChange(stepVal)}
                className={`tabular-nums rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700/80 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {stepVal}
              </button>
            );
          })}
        </div>
        {hint?.clinicalNote && (
          <p className="text-[10px] text-slate-500">{hint.clinicalNote}</p>
        )}
      </div>
    );
  }

  const outOfRange = numericValue < spec.min || numericValue > spec.max;
  const step = hint?.step ?? (Number.isInteger(spec.median) ? 1 : 0.1);

  return (
    <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`feat-${name}`} className="text-xs font-medium text-slate-200">
          {label}
          {hint?.unit ? (
            <span className="ml-1 text-[10px] font-normal text-slate-400">({hint.unit})</span>
          ) : null}
        </label>
        <span className="tabular-nums text-[10px] text-slate-500">
          [{Number(spec.min.toFixed(1))}–{Number(spec.max.toFixed(1))}]
        </span>
      </div>
      <input
        id={`feat-${name}`}
        type="number"
        step={step}
        value={Number.isFinite(numericValue) ? numericValue : ''}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') {
            return;
          }
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) {
            onChange(parsed);
          }
        }}
        className={`tabular-nums w-full rounded-md border bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-100 outline-none transition focus:ring-2 ${
          outOfRange
            ? 'border-amber-500/60 focus:border-amber-400 focus:ring-amber-500/20'
            : 'border-slate-700/80 focus:border-sky-400 focus:ring-sky-500/20'
        }`}
      />
      {outOfRange && (
        <p className="text-[10px] text-amber-400">
          Outside training range ({Number(spec.min.toFixed(1))}–{Number(spec.max.toFixed(1))});
          extrapolated output.
        </p>
      )}
    </div>
  );
}

export function PatientInputPanel({
  schema,
  values,
  onChangeFeature,
  onApplyPreset,
  onSubmit,
  isPredicting,
  isDirty,
  activePreset,
}: PatientInputPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of CLINICAL_GROUPS) {
      initial[group.id] = group.defaultOpen;
    }
    initial.other = false;
    return initial;
  });

  const sections = useMemo<ClinicalGroupConfig[]>(() => {
    const knownSet = new Set<string>();
    const list: ClinicalGroupConfig[] = CLINICAL_GROUPS.map((g) => {
      const present = g.featureNames.filter((name) => Boolean(schema.features[name]));
      present.forEach((n) => knownSet.add(n));
      return { ...g, featureNames: present };
    }).filter((g) => g.featureNames.length > 0);

    const remaining = schema.feature_names.filter((name) => !knownSet.has(name));
    if (remaining.length > 0) {
      list.push({
        id: 'other',
        title: 'Additional Clinical Features',
        subtitle: 'Schema-defined features',
        defaultOpen: false,
        featureNames: remaining,
      });
    }
    return list;
  }, [schema]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950/85 shadow-xl"
    >
      {/* Header & Quick Presets */}
      <div className="space-y-3 border-b border-slate-800 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Patient Clinical Profile</h2>
            <p className="text-[11px] text-slate-400">
              {schema.n_features} validated features from training schema
            </p>
          </div>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
            {activePreset}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onApplyPreset('high')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              activePreset === 'high'
                ? 'border-red-500/60 bg-red-500/15 text-red-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-red-500/40 hover:bg-red-500/10'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5 text-red-400" />
            Load High-Risk Sample
          </button>

          <button
            type="button"
            onClick={() => onApplyPreset('low')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              activePreset === 'low'
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-500/40 hover:bg-emerald-500/10'
            }`}
          >
            <TrendingDown className="h-3.5 w-3.5 text-emerald-400" />
            Load Low-Risk Sample
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter 54 features (e.g. EF-TTE, ST, LDL)..."
              className="w-full rounded-lg border border-slate-800 bg-slate-900/90 py-1.5 pl-8 pr-2.5 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-sky-500/70"
            />
          </div>
          <button
            type="button"
            onClick={() => onApplyPreset('median')}
            title="Reset all 54 features to training medians / modes"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Medians
          </button>
        </div>
      </div>

      {/* Scrollable Accordion Feature Sections */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 lg:max-h-[680px]">
        {sections.map((section) => {
          const matchingFeatures = normalizedQuery
            ? section.featureNames.filter((name) => {
                const label = getFeatureLabel(name).toLowerCase();
                return (
                  name.toLowerCase().includes(normalizedQuery) ||
                  label.includes(normalizedQuery)
                );
              })
            : section.featureNames;

          if (matchingFeatures.length === 0) {
            return null;
          }

          const isOpen = normalizedQuery ? true : Boolean(openGroups[section.id]);

          return (
            <div
              key={section.id}
              className="overflow-hidden rounded-lg border border-slate-800/90 bg-slate-900/35"
            >
              <button
                type="button"
                onClick={() => toggleGroup(section.id)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-slate-900/70"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-100">{section.title}</span>
                    <span className="tabular-nums rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {matchingFeatures.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{section.subtitle}</p>
                </div>
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>

              {isOpen && (
                <div className="grid grid-cols-1 gap-2 border-t border-slate-800/80 p-2.5 sm:grid-cols-2 lg:grid-cols-1">
                  {matchingFeatures.map((featName) => {
                    const spec = schema.features[featName];
                    if (!spec) {
                      return null;
                    }
                    return (
                      <FeatureControl
                        key={featName}
                        name={featName}
                        spec={spec}
                        value={values[featName]}
                        onChange={(val) => onChangeFeature(featName, val)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Sticky Submit Footer */}
      <div className="border-t border-slate-800 bg-slate-950/95 p-3">
        {isDirty && (
          <div className="mb-2 flex items-center gap-1.5 text-[11px] text-sky-300">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
            Inputs modified — run analysis to refresh predictions &amp; 3D risk map
          </div>
        )}
        <button
          type="submit"
          disabled={isPredicting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPredicting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Computing Risk &amp; SHAP...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Analyze Coronary Risk
            </>
          )}
        </button>
      </div>
    </form>
  );
}
