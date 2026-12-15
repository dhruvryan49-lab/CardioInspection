import { useMemo, useState, type FocusEvent, type MouseEvent } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { formatPatientValue, getFeatureLabel } from '../data/featureGroups';
import type {
  FeatureContribution,
  PredictResponse,
  SchemaResponse,
  TargetName,
} from '../types/api';
import { CountUp } from './ui/CountUp';

interface ShapChartProps {
  prediction: PredictResponse | null;
  schema: SchemaResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
}

const TARGET_TABS: { id: TargetName; label: string }[] = [
  { id: 'Cath', label: 'Overall' },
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
  const [hoveredTip, setHoveredTip] = useState<{
    feat: FeatureContribution;
    top: number;
    left: number;
  } | null>(null);

  const explanation = prediction?.explanations[selectedTarget];
  const targetProb =
    selectedTarget === 'Cath'
      ? prediction?.overall_cad.probability
      : prediction?.vessels[selectedTarget].probability;

  const { visibleFeatures, maxAbsShap, baseProbability, positiveSum, negativeSum } =
    useMemo(() => {
      if (!explanation) {
        return {
          visibleFeatures: [],
          maxAbsShap: 1,
          baseProbability: 0.5,
          positiveSum: 0,
          negativeSum: 0,
        };
      }
      const items = showAll ? explanation.features : explanation.features.slice(0, 8);
      const maxAbs = Math.max(
        0.05,
        ...items.map((item) => Math.abs(item.shap_value)),
      );
      let pos = 0;
      let neg = 0;
      for (const f of explanation.features) {
        if (f.shap_value >= 0) {
          pos += f.shap_value;
        } else {
          neg += f.shap_value;
        }
      }
      return {
        visibleFeatures: items,
        maxAbsShap: maxAbs,
        baseProbability: sigmoid(explanation.base_value),
        positiveSum: pos,
        negativeSum: neg,
      };
    }, [explanation, showAll]);

  const targetTitle = schema?.targets[selectedTarget]?.label ?? selectedTarget;
  const posteriorDeltaPct =
    targetProb !== undefined ? (targetProb - baseProbability) * 100 : 0;

  const showFeatureTooltip = (
    e: MouseEvent<HTMLDivElement> | FocusEvent<HTMLDivElement>,
    feat: FeatureContribution,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const placeAbove = rect.top > 135;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
    const left = Math.max(
      140,
      Math.min(window.innerWidth - 140, rect.left + rect.width * 0.5),
    );
    setHoveredTip({ feat, top: placeAbove ? top : -top, left });
  };

  return (
    <div className="flex h-[460px] flex-col overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#111112]/92 p-5 text-neutral-100 shadow-[0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-md">
      {/* Header Row with Pill Selectors */}
      <div className="shrink-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium text-neutral-400">
              Feature Attribution &middot; {targetTitle}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              {targetProb !== undefined ? (
                <CountUp
                  to={targetProb * 100}
                  decimals={1}
                  duration={0.5}
                  suffix="%"
                  className="text-3xl font-light tracking-tight text-white"
                />
              ) : (
                <span className="tabular-nums text-3xl font-light text-white">—</span>
              )}

              {explanation && targetProb !== undefined && (
                <span
                  className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    posteriorDeltaPct <= -0.05
                      ? 'bg-[#2dd47e] text-emerald-950'
                      : posteriorDeltaPct >= 0.05
                        ? 'bg-[#ff4d24] text-white'
                        : 'bg-white/10 text-neutral-300'
                  }`}
                >
                  {posteriorDeltaPct <= -0.05 ? (
                    <ArrowDownRight className="h-3 w-3" />
                  ) : (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                  {posteriorDeltaPct >= 0 ? '+' : ''}
                  {posteriorDeltaPct.toFixed(1)}% vs prior
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#18181b] p-0.5">
              {TARGET_TABS.map((tab) => {
                const active = selectedTarget === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTarget(tab.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'bg-white text-zinc-950'
                        : 'text-neutral-400 hover:text-neutral-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {explanation && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="rounded-full border border-white/[0.08] bg-[#18181b] px-3 py-1.5 text-[11px] font-medium text-neutral-200 transition hover:border-white/25 hover:text-white"
              >
                {showAll ? 'Top 8' : `All ${explanation.features.length}`}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2 text-[11px] text-neutral-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-full bg-[#2dd47e] cardio-hatched-bg" />
            Protective (&minus;SHAP)
          </span>
          <span className="inline-flex items-center gap-1.5">
            Risk Push (+SHAP)
            <span className="h-2 w-3.5 rounded-full bg-[#ff4d24]" />
          </span>
        </div>
      </div>

      {/* Internally Scrollable Capsule Bars */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto py-3 pr-1">
        {!explanation ? (
          <div className="flex h-40 items-center justify-center text-xs text-neutral-500">
            Update clinical parameters to inspect feature attributions.
          </div>
        ) : (
          visibleFeatures.map((feat) => {
            const val = feat.shap_value;
            const isPositive = val >= 0;
            const ratio = Math.min(1, Math.abs(val) / maxAbsShap);
            const widthPct = Math.max(4, ratio * 100);
            const displayLabel = getFeatureLabel(feat.name);
            const formattedVal = formatPatientValue(feat.value);
            const posBarColor = ratio > 0.55 ? '#ff4d24' : '#f4c41f';

            return (
              <div
                key={feat.name}
                tabIndex={0}
                onMouseEnter={(e) => showFeatureTooltip(e, feat)}
                onMouseMove={(e) => showFeatureTooltip(e, feat)}
                onMouseLeave={() => setHoveredTip(null)}
                onFocus={(e) => showFeatureTooltip(e, feat)}
                onBlur={() => setHoveredTip(null)}
                className="group cursor-default rounded-2xl border border-white/[0.04] bg-[#161618]/80 px-3 py-2 outline-none transition hover:border-white/15 hover:bg-[#1a1a1d]"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-neutral-200">{displayLabel}</span>
                    <span className="tabular-nums shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-medium text-neutral-300">
                      {formattedVal}
                    </span>
                  </div>
                  <span
                    className={`tabular-nums shrink-0 font-mono text-[11px] font-medium ${
                      Math.abs(val) < 1e-4
                        ? 'text-neutral-500'
                        : isPositive
                          ? ratio > 0.55
                            ? 'text-[#ff6b4a]'
                            : 'text-[#f7d44c]'
                          : 'text-[#4ade95]'
                    }`}
                  >
                    {val >= 0 ? '+' : ''}
                    {val.toFixed(3)}
                  </span>
                </div>

                {/* Diverging Capsule Track (Image 3 capsule & hatch grammar) */}
                <div className="relative grid h-2.5 w-full grid-cols-2 overflow-hidden rounded-full bg-[#1f1f23] p-[1px]">
                  <div className="flex justify-end border-r border-white/10 pr-[1px]">
                    {!isPositive && (
                      <div
                        className="h-full rounded-full bg-[#2dd47e] cardio-hatched-bg transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex justify-start pl-[1px]">
                    {isPositive && (
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: posBarColor,
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 3-Column Bottom Attribution Summary Tray (matching Ref Image 3 footer) */}
      {explanation && (
        <div className="mt-2 grid shrink-0 grid-cols-3 divide-x divide-white/[0.06] rounded-[16px] border border-white/[0.05] bg-[#17171a] px-3 py-2.5 text-center">
          <div>
            <p className="text-[11px] text-neutral-400">Prior Baseline</p>
            <p className="tabular-nums mt-0.5 text-sm font-medium text-white">
              {(baseProbability * 100).toFixed(1)}%
            </p>
          </div>
          <div>
            <p className="text-[11px] text-neutral-400">Risk Push</p>
            <p className="tabular-nums mt-0.5 text-sm font-medium text-[#ff6b4a]">
              +{positiveSum.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-neutral-400">Protective Pull</p>
            <p className="tabular-nums mt-0.5 text-sm font-medium text-[#4ade95]">
              {negativeSum.toFixed(2)}
            </p>
          </div>
        </div>
      )}

      {/* Unclipped Rich Hover Tooltip */}
      {hoveredTip && (() => {
        const feat = hoveredTip.feat;
        const spec = schema?.features[feat.name];
        const baselineText = spec
          ? spec.dtype === 'numerical'
            ? formatPatientValue(spec.median)
            : spec.mode
          : '—';
        const shap = feat.shap_value;
        const placeAbove = hoveredTip.top >= 0;
        const yPx = Math.abs(hoveredTip.top);

        return (
          <div
            role="tooltip"
            style={{
              left: `${hoveredTip.left}px`,
              top: `${yPx}px`,
              transform: placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            }}
            className="pointer-events-none fixed z-50 w-64 rounded-2xl border border-white/15 bg-[#09090b]/95 px-3.5 py-2.5 text-[11px] shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <span className="truncate font-semibold text-white">
                {getFeatureLabel(feat.name)}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-neutral-400">{feat.name}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
              <span className="text-neutral-400">Patient value</span>
              <span className="tabular-nums text-right font-semibold text-white">
                {formatPatientValue(feat.value)}
              </span>
              <span className="text-neutral-400">Cohort median/mode</span>
              <span className="tabular-nums text-right font-medium text-neutral-300">
                {baselineText}
              </span>
              <span className="text-neutral-400">Log-odds SHAP</span>
              <span
                className={`tabular-nums text-right font-mono font-semibold ${
                  Math.abs(shap) < 1e-4
                    ? 'text-neutral-400'
                    : shap >= 0
                      ? 'text-[#ff6b4a]'
                      : 'text-[#4ade95]'
                }`}
              >
                {shap >= 0 ? '+' : ''}
                {shap.toFixed(4)}
              </span>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
