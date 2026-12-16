import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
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
  onClose?: () => void;
  isPredicting: boolean;
  isDirty: boolean;
  activePreset: PresetKind;
  presetRevision?: number;
}

const VALID_NUMBER_DRAFT_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

function formatNumericDraft(val: number): string {
  if (!Number.isFinite(val)) {
    return '';
  }
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(4)));
}

export function isFeatureModified(
  spec: FeatureSpec | undefined,
  value: PatientFeatureValue | undefined,
): boolean {
  if (!spec || value === undefined) {
    return false;
  }
  if (spec.dtype === 'categorical') {
    return String(value) !== spec.mode;
  }
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.abs(value - spec.median) > 1e-4
  );
}

function buildNumericDraftMap(
  schema: SchemaResponse,
  values: PatientPayload,
): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const name of schema.feature_names) {
    const spec = schema.features[name];
    if (spec?.dtype === 'numerical') {
      const rawVal = values[name];
      const numeric =
        typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : spec.median;
      drafts[name] = formatNumericDraft(numeric);
    }
  }
  return drafts;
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
  draftValue,
  onChange,
  onDraftChange,
  onDraftBlur,
}: {
  name: string;
  spec: FeatureSpec;
  value: PatientFeatureValue | undefined;
  draftValue?: string;
  onChange: (val: PatientFeatureValue) => void;
  onDraftChange?: (raw: string) => void;
  onDraftBlur?: () => void;
}) {
  const hint = FEATURE_UI_HINTS[name];
  const label = getFeatureLabel(name);

  if (spec.dtype === 'categorical') {
    const current = String(value ?? spec.mode);
    return (
      <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-[#161618] p-3">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[13px] font-medium text-neutral-200">{label}</label>
          <span className="text-[11px] text-neutral-500">{name}</span>
        </div>
        <div className="grid grid-flow-col auto-cols-fr gap-1">
          {spec.categories.map((cat) => {
            const active = current === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onChange(cat)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-white/[0.08] bg-[#1c1c1f] text-neutral-400 hover:border-white/20 hover:text-neutral-100'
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

  const numericValue =
    typeof value === 'number' && Number.isFinite(value) ? value : spec.median;
  const kind = hint?.numericKind;

  if (kind === 'binary') {
    const isOne = Math.round(numericValue) === 1;
    return (
      <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-[#161618] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-neutral-200">{label}</span>
          <span className="text-[11px] text-neutral-500">{name}</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChange(0)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              !isOne
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/[0.08] bg-[#1c1c1f] text-neutral-400 hover:border-white/20 hover:text-neutral-100'
            }`}
          >
            No (0)
          </button>
          <button
            type="button"
            onClick={() => onChange(1)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              isOne
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/[0.08] bg-[#1c1c1f] text-neutral-400 hover:border-white/20 hover:text-neutral-100'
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
      <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-[#161618] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-neutral-200">{label}</span>
          <span className="tabular-nums text-[11px] text-neutral-500">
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
                className={`tabular-nums rounded-full border px-2 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-white/[0.08] bg-[#1c1c1f] text-neutral-400 hover:border-white/20 hover:text-neutral-100'
                }`}
              >
                {stepVal}
              </button>
            );
          })}
        </div>
        {hint?.clinicalNote && (
          <p className="text-[11px] text-neutral-500">{hint.clinicalNote}</p>
        )}
      </div>
    );
  }

  const outOfRange = numericValue < spec.min || numericValue > spec.max;
  const displayDraft =
    draftValue !== undefined ? draftValue : formatNumericDraft(numericValue);

  return (
    <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-[#161618] p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`feat-${name}`} className="text-[13px] font-medium text-neutral-200">
          {label}
          {hint?.unit ? (
            <span className="ml-1 text-[11px] font-normal text-neutral-400">
              ({hint.unit})
            </span>
          ) : null}
        </label>
        <span className="tabular-nums text-[11px] text-neutral-500">
          [{Number(spec.min.toFixed(1))}–{Number(spec.max.toFixed(1))}]
        </span>
      </div>
      <input
        id={`feat-${name}`}
        type="text"
        inputMode="decimal"
        value={displayDraft}
        onChange={(e) => {
          onDraftChange?.(e.target.value);
        }}
        onBlur={() => {
          onDraftBlur?.();
        }}
        className={`tabular-nums w-full rounded-xl border bg-[#0d0d0f] px-3 py-2 text-[13px] text-white outline-none transition focus:ring-2 ${
          outOfRange
            ? 'border-[#f4c41f]/70 focus:border-[#f4c41f] focus:ring-[#f4c41f]/20'
            : 'border-white/[0.08] focus:border-white/40 focus:ring-white/10'
        }`}
      />
      {outOfRange && (
        <p className="text-[11px] text-[#f7d44c]">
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
  onClose,
  isPredicting,
  isDirty,
  activePreset,
  presetRevision = 0,
}: PatientInputPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showModifiedOnly, setShowModifiedOnly] = useState(false);
  const [draftValues, setDraftValues] = useState<Record<string, string>>(() =>
    buildNumericDraftMap(schema, values),
  );

  // Sync draft numeric strings cleanly whenever presets (Median, High-Risk, Low-Risk) load
  useEffect(() => {
    setDraftValues(buildNumericDraftMap(schema, values));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema, presetRevision]);

  const handleNumericDraftChange = (name: string, raw: string) => {
    setDraftValues((prev) => ({ ...prev, [name]: raw }));
    const trimmed = raw.trim();
    if (trimmed === '' || !VALID_NUMBER_DRAFT_RE.test(trimmed)) {
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      onChangeFeature(name, parsed);
    }
  };

  const handleNumericDraftBlur = (name: string, spec: FeatureSpec) => {
    if (spec.dtype !== 'numerical') {
      return;
    }
    const raw = (draftValues[name] ?? '').trim();
    const currentVal = values[name];
    const fallback =
      typeof currentVal === 'number' && Number.isFinite(currentVal)
        ? currentVal
        : spec.median;

    if (raw === '' || !VALID_NUMBER_DRAFT_RE.test(raw)) {
      setDraftValues((prev) => ({ ...prev, [name]: formatNumericDraft(fallback) }));
      return;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setDraftValues((prev) => ({ ...prev, [name]: formatNumericDraft(fallback) }));
      return;
    }

    const normalized = spec.min >= 0 ? Math.max(0, parsed) : parsed;
    if (normalized !== currentVal) {
      onChangeFeature(name, normalized);
    }
    setDraftValues((prev) => ({ ...prev, [name]: formatNumericDraft(normalized) }));
  };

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

  const modifiedCount = useMemo(() => {
    let count = 0;
    for (const name of schema.feature_names) {
      if (isFeatureModified(schema.features[name], values[name])) {
        count += 1;
      }
    }
    return count;
  }, [schema, values]);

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
      className="flex h-full flex-col overflow-hidden bg-[#0e0e10] text-neutral-100"
    >
      {/* Drawer Header & Quick Presets */}
      <div className="space-y-3 border-b border-white/[0.07] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium tracking-tight text-white">
              Patient Clinical Profile
            </h2>
            <p className="mt-0.5 text-[13px] text-neutral-400">
              {schema.n_features} physiological parameters &middot; Edit or apply presets
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close clinical profile drawer"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#18181b] text-neutral-300 transition hover:border-white/25 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onApplyPreset('high')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition ${
              activePreset === 'high'
                ? 'border-[#ff4d24] bg-[#ff4d24] text-white'
                : 'border-white/10 bg-[#18181b] text-neutral-200 hover:border-[#ff4d24]/50 hover:text-white'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            High-Risk Sample
          </button>

          <button
            type="button"
            onClick={() => onApplyPreset('low')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition ${
              activePreset === 'low'
                ? 'border-[#2dd47e] bg-[#2dd47e] text-emerald-950'
                : 'border-white/10 bg-[#18181b] text-neutral-200 hover:border-[#2dd47e]/50 hover:text-white'
            }`}
          >
            <TrendingDown className="h-3.5 w-3.5" />
            Low-Risk Sample
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[150px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 54 features..."
              className="w-full rounded-full border border-white/[0.08] bg-[#161618] py-1.5 pl-8 pr-3 text-xs text-neutral-100 placeholder-neutral-500 outline-none focus:border-white/30"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowModifiedOnly((v) => !v)}
            aria-pressed={showModifiedOnly}
            title="Filter to features differing from training medians / modes"
            className={`tabular-nums inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              showModifiedOnly
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/[0.08] bg-[#161618] text-neutral-300 hover:border-white/25 hover:text-white'
            }`}
          >
            Modified ({modifiedCount})
          </button>
          <button
            type="button"
            onClick={() => onApplyPreset('median')}
            title="Reset all 54 features to training medians / modes"
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#161618] px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:border-white/25 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Medians
          </button>
        </div>
      </div>

      {/* Scrollable Accordion Feature Sections */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
        {showModifiedOnly && modifiedCount === 0 && (
          <div className="rounded-2xl border border-white/[0.06] bg-[#141416] px-4 py-8 text-center text-xs text-neutral-400">
            All 54 features currently match cohort medians &amp; modes.
          </div>
        )}
        {sections.map((section) => {
          const matchingFeatures = section.featureNames.filter((name) => {
            if (showModifiedOnly && !isFeatureModified(schema.features[name], values[name])) {
              return false;
            }
            if (!normalizedQuery) {
              return true;
            }
            const label = getFeatureLabel(name).toLowerCase();
            return (
              name.toLowerCase().includes(normalizedQuery) ||
              label.includes(normalizedQuery)
            );
          });

          if (matchingFeatures.length === 0) {
            return null;
          }

          const isOpen =
            normalizedQuery || showModifiedOnly ? true : Boolean(openGroups[section.id]);

          return (
            <div
              key={section.id}
              className="overflow-hidden rounded-[18px] border border-white/[0.06] bg-[#121214]"
            >
              <button
                type="button"
                onClick={() => toggleGroup(section.id)}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-white/[0.03]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-neutral-100">{section.title}</span>
                    <span className="tabular-nums rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] text-neutral-300">
                      {matchingFeatures.length}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-500">{section.subtitle}</p>
                </div>
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-neutral-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />
                )}
              </button>

              {isOpen && (
                <div className="grid grid-cols-1 gap-2 border-t border-white/[0.05] p-3 sm:grid-cols-2">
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
                        draftValue={draftValues[featName]}
                        onChange={(val) => onChangeFeature(featName, val)}
                        onDraftChange={(raw) => handleNumericDraftChange(featName, raw)}
                        onDraftBlur={() => handleNumericDraftBlur(featName, spec)}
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
      <div className="border-t border-white/[0.07] bg-[#0a0a0c] p-4">
        {isDirty && (
          <p className="mb-2 text-center text-[11px] text-neutral-400">
            Clinical values updated &mdash; compute risk to refresh 3D vessels &amp; attributions.
          </p>
        )}
        <button
          type="submit"
          disabled={isPredicting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-zinc-950 shadow-lg transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPredicting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing Risk...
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
