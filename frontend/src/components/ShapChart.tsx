import { useMemo, useState } from 'react';
import { BarChart3, ArrowLeft, ArrowRight } from 'lucide-react';
import { formatPatientValue, getFeatureLabel } from '../data/featureGroups';
import type { PredictResponse, SchemaResponse, TargetName } from '../types/api';

interface ShapChartProps {
  prediction: PredictResponse | null;
  schema: SchemaResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
}

const TARGET_TABS: { id: TargetName; label: string }[] = [
  { id: 'Cath', label: 'Overall CAD' },
  { id: 'LAD', label: 'LAD' },
  { id: 'LCX', label: 'LCX' },
  { id: 'RCA', label: 'RCA' },
];

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function ShapChart({
  prediction,
  schema,
  selectedTarget,
  onSelectTarget,
}: ShapChartProps) {
  const [showAll, setShowAll] = useState(false);

  const explanation = prediction?.explanations[selectedTarget];
  const targetProb =
    selectedTarget === 'Cath'
      ? prediction?.overall_cad.probability
      : prediction?.vessels[selectedTarget].probability;

  const { visibleFeatures, maxAbsShap, baseProbability } = useMemo(() => {
    if (!explanation) {
      return { visibleFeatures: [], maxAbsShap: 1, baseProbability: 0.5 };
    }
    const items = showAll ? explanation.features : explanation.features.slice(0, 14);
    const maxAbs = Math.max(
      0.05,
      ...items.map((item) => Math.abs(item.shap_value)),
    );
    return {
      visibleFeatures: items,
      maxAbsShap: maxAbs,
      baseProbability: sigmoid(explanation.base_value),
    };
  }, [explanation, showAll]);

  const targetTitle = schema?.targets[selectedTarget]?.label ?? selectedTarget;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950/85 shadow-xl">
      {/* Header & Target Tabs */}
      <div className="space-y-3 border-b border-slate-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                SHAP Feature Attribution — {targetTitle}
              </h2>
              <p className="text-[11px] text-slate-400">
                Additive log-odds contributions aggregated across all 54 clinical features
              </p>
            </div>
          </div>

          {explanation && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-slate-500"
            >
              {showAll ? 'Show Top 14' : `Show All (${explanation.features.length})`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-800 bg-slate-900/70 p-1">
          {TARGET_TABS.map((tab) => {
            const active = selectedTarget === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTarget(tab.id)}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {explanation && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/45 px-3 py-2 text-[11px]">
            <div className="text-slate-300">
              Model Prior Baseline:{' '}
              <span className="tabular-nums font-semibold text-slate-100">
                {(baseProbability * 100).toFixed(1)}%
              </span>{' '}
              <span className="tabular-nums text-slate-500">
                (log-odds {explanation.base_value >= 0 ? '+' : ''}
                {explanation.base_value.toFixed(3)})
              </span>
            </div>
            {targetProb !== undefined && (
              <div className="text-slate-300">
                Patient Posterior:{' '}
                <span className="tabular-nums font-semibold text-sky-300">
                  {(targetProb * 100).toFixed(1)}%
                </span>
              </div>
            )}
          </div>
        )}

        {/* Direction Legend */}
        <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <ArrowLeft className="h-3 w-3" />
            Protective / Lowers Risk (&minus;SHAP)
          </span>
          <span className="inline-flex items-center gap-1 text-red-400">
            Increases Risk (+SHAP)
            <ArrowRight className="h-3 w-3" />
          </span>
        </div>
      </div>

      {/* Diverging SHAP Bars */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3 lg:max-h-[540px]">
        {!explanation ? (
          <div className="flex h-48 items-center justify-center text-xs text-slate-500">
            Run risk analysis to inspect SHAP feature attributions.
          </div>
        ) : (
          visibleFeatures.map((feat) => {
            const val = feat.shap_value;
            const isPositive = val >= 0;
            const widthPct = Math.min(100, (Math.abs(val) / maxAbsShap) * 100);
            const displayLabel = getFeatureLabel(feat.name);
            const formattedVal = formatPatientValue(feat.value);

            return (
              <div
                key={feat.name}
                title={`${feat.name} = ${formattedVal} | SHAP = ${
                  val >= 0 ? '+' : ''
                }${val.toFixed(4)} log-odds`}
                className="rounded-lg border border-slate-800/70 bg-slate-900/35 px-3 py-2 transition hover:border-slate-700"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-slate-200">{displayLabel}</span>
                    <span className="tabular-nums shrink-0 rounded border border-slate-700/80 bg-slate-950 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                      {formattedVal}
                    </span>
                  </div>
                  <span
                    className={`tabular-nums shrink-0 font-mono text-[11px] font-semibold ${
                      Math.abs(val) < 1e-4
                        ? 'text-slate-500'
                        : isPositive
                          ? 'text-red-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {val >= 0 ? '+' : ''}
                    {val.toFixed(3)}
                  </span>
                </div>

                {/* Diverging zero-centered bar track */}
                <div className="relative grid h-2.5 w-full grid-cols-2 overflow-hidden rounded-full bg-slate-900">
                  {/* Left half: negative SHAP */}
                  <div className="flex justify-end border-r border-slate-700/80">
                    {!isPositive && (
                      <div
                        className="h-full rounded-l-full bg-emerald-500/85 transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                  {/* Right half: positive SHAP */}
                  <div className="flex justify-start">
                    {isPositive && (
                      <div
                        className="h-full rounded-r-full bg-red-500/85 transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
