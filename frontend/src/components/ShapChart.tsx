import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronDown, Info } from 'lucide-react';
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
  const [canScrollMore, setCanScrollMore] = useState(false);
  const [infoTip, setInfoTip] = useState<{
    title: string;
    body: string;
    top: number;
    left: number;
  } | null>(null);
  const [hoveredTip, setHoveredTip] = useState<{
    feat: FeatureContribution;
    top: number;
    left: number;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const explanation = prediction?.explanations[selectedTarget];
  const targetProb =
    selectedTarget === 'Cath'
      ? prediction?.overall_cad.probability
      : prediction?.vessels[selectedTarget].probability;

  const {
    visibleFeatures,
    maxAbsShap,
    baseLogOdds,
    baseProbability,
    positiveSum,
    negativeSum,
    netLogOdds,
  } = useMemo(() => {
    if (!explanation) {
      return {
        visibleFeatures: [],
        maxAbsShap: 1,
        baseLogOdds: 0,
        baseProbability: 0.5,
        positiveSum: 0,
        negativeSum: 0,
        netLogOdds: 0,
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
    const baseVal = explanation.base_value;
    return {
      visibleFeatures: items,
      maxAbsShap: maxAbs,
      baseLogOdds: baseVal,
      baseProbability: sigmoid(baseVal),
      positiveSum: pos,
      negativeSum: neg,
      netLogOdds: baseVal + pos + neg,
    };
  }, [explanation, showAll]);

  const updateScrollCue = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) {
      setCanScrollMore(false);
      return;
    }
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    setCanScrollMore(remaining > 10);
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(updateScrollCue);
    window.addEventListener('resize', updateScrollCue);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateScrollCue);
    };
  }, [visibleFeatures, selectedTarget, showAll, updateScrollCue]);

  const targetTitle = schema?.targets[selectedTarget]?.label ?? selectedTarget;
  const posteriorDeltaPp =
    targetProb !== undefined ? (targetProb - baseProbability) * 100 : 0;
  const isDeltaNearZero = Math.abs(posteriorDeltaPp) < 0.05;

  const showFeatureTooltip = (
    e: MouseEvent<HTMLDivElement> | FocusEvent<HTMLDivElement>,
    feat: FeatureContribution,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const placeAbove = rect.top > 135;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
    const left = Math.max(
      145,
      Math.min(window.innerWidth - 145, rect.left + rect.width * 0.5),
    );
    setInfoTip(null);
    setHoveredTip({ feat, top: placeAbove ? top : -top, left });
  };

  const showInfoTooltip = (
    e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>,
    title: string,
    body: string,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const placeAbove = rect.top > 140;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
    const left = Math.max(
      165,
      Math.min(window.innerWidth - 165, rect.left + rect.width * 0.5),
    );
    setHoveredTip(null);
    setInfoTip({ title, body, top: placeAbove ? top : -top, left });
  };

  const cohortSize = schema?.n_samples ?? 303;
  const baselineTooltipBody =
    `Training cohort baseline: model expected prior risk across all N = ${cohortSize} retrospective patients ` +
    `before patient-specific features (σ(${baseLogOdds.toFixed(3)}) = ${(baseProbability * 100).toFixed(1)}%). ` +
    `Shifts are expressed in signed percentage points (pp).`;

  const mathTooltipBody =
    `Additive log-odds decomposition: Base Log-Odds (${baseLogOdds >= 0 ? '+' : ''}${baseLogOdds.toFixed(3)}) ` +
    `+ Risk Push (+${positiveSum.toFixed(3)}) ` +
    `+ Protective Pull (${negativeSum.toFixed(3)}) ` +
    `= Net Log-Odds (${netLogOdds >= 0 ? '+' : ''}${netLogOdds.toFixed(3)}). ` +
    `Passing Net Log-Odds through the logistic sigmoid σ(z) = 1 / (1 + e⁻ᶻ) yields the ` +
    `${targetProb !== undefined ? (targetProb * 100).toFixed(1) : '—'}% posterior probability.`;

  return (
    <div className="flex h-[460px] flex-col overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#111112]/92 p-5 text-neutral-100 shadow-[0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-md">
      {/* Header Row with Pill Selectors */}
      <div className="shrink-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-neutral-300">
              Feature Attribution &middot; {targetTitle}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              {targetProb !== undefined ? (
                <CountUp
                  to={targetProb * 100}
                  decimals={1}
                  duration={0.5}
                  suffix="%"
                  className="text-[34px] font-normal tracking-tight text-white"
                />
              ) : (
                <span className="tabular-nums text-[34px] font-normal text-white">—</span>
              )}

              {explanation && targetProb !== undefined && (
                <span
                  tabIndex={0}
                  onMouseEnter={(e) => showInfoTooltip(e, 'Training Cohort Baseline', baselineTooltipBody)}
                  onMouseLeave={() => setInfoTip(null)}
                  onFocus={(e) => showInfoTooltip(e, 'Training Cohort Baseline', baselineTooltipBody)}
                  onBlur={() => setInfoTip(null)}
                  className={`tabular-nums inline-flex cursor-help items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold outline-none ${
                    isDeltaNearZero
                      ? 'bg-white/15 text-neutral-100'
                      : posteriorDeltaPp < 0
                        ? 'bg-[#2dd47e] text-emerald-950'
                        : 'bg-[#ff4d24] text-white'
                  }`}
                >
                  {!isDeltaNearZero &&
                    (posteriorDeltaPp < 0 ? (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ))}
                  <span>
                    {isDeltaNearZero
                      ? '0.0 pp vs baseline'
                      : `${posteriorDeltaPp > 0 ? '+' : ''}${posteriorDeltaPp.toFixed(1)} pp vs baseline`}
                  </span>
                  <Info className="h-3 w-3 opacity-80" />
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
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-white text-zinc-950'
                        : 'text-neutral-300 hover:text-white'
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
                className="rounded-full border border-white/[0.1] bg-[#18181b] px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:border-white/30 hover:text-white"
              >
                {showAll ? 'Top 8' : `All ${explanation.features.length}`}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-white/[0.07] pb-2 text-xs text-neutral-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-full bg-[#2dd47e] cardio-hatched-bg" />
            Protective (&minus;log-odds)
          </span>
          <span className="inline-flex items-center gap-1.5">
            Risk Push (+log-odds)
            <span className="h-2 w-3.5 rounded-full bg-[#ff4d24]" />
          </span>
        </div>
      </div>

      {/* Internally Scrollable Capsule Bars with Bottom Gradient Fade & Scroll Cue */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollContainerRef}
          onScroll={updateScrollCue}
          className="h-full space-y-2 overflow-y-auto pb-6 pt-3 pr-1"
        >
          {!explanation ? (
            <div className="flex h-40 items-center justify-center text-[13px] text-neutral-400">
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
                  className="group cursor-default rounded-2xl border border-white/[0.05] bg-[#161618]/85 px-3 py-2 outline-none transition hover:border-white/20 hover:bg-[#1b1b1f]"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-neutral-100">{displayLabel}</span>
                      <span className="tabular-nums shrink-0 rounded-full bg-white/[0.09] px-2 py-0.5 text-[11px] font-medium text-neutral-200">
                        {formattedVal}
                      </span>
                    </div>
                    <span
                      className={`tabular-nums shrink-0 text-xs font-medium ${
                        Math.abs(val) < 1e-4
                          ? 'text-neutral-300'
                          : isPositive
                            ? ratio > 0.55
                              ? 'text-[#ff7b5d]'
                              : 'text-[#f7d44c]'
                            : 'text-[#4ade95]'
                      }`}
                    >
                      {val >= 0 ? '+' : ''}
                      {val.toFixed(3)}
                    </span>
                  </div>

                  {/* Diverging Capsule Track */}
                  <div className="relative grid h-2.5 w-full grid-cols-2 overflow-hidden rounded-full bg-[#1f1f24] p-[1px]">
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

        {/* Bottom Gradient Fade + Scroll Indicator when additional rows sit below the fold */}
        {canScrollMore && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-12 items-end justify-center bg-gradient-to-t from-[#111112] via-[#111112]/85 to-transparent pb-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#18181b]/95 px-2.5 py-0.5 text-[11px] font-medium text-neutral-200 shadow-md">
              <ChevronDown className="h-3 w-3 text-neutral-300" />
              Scroll for more ({visibleFeatures.length} features)
            </span>
          </div>
        )}
      </div>

      {/* Unified Additive Log-Odds -> Posterior Probability Summary Footer */}
      {explanation && (
        <div
          tabIndex={0}
          onMouseEnter={(e) => showInfoTooltip(e, 'Log-Odds → Sigmoid Math', mathTooltipBody)}
          onMouseLeave={() => setInfoTip(null)}
          onFocus={(e) => showInfoTooltip(e, 'Log-Odds → Sigmoid Math', mathTooltipBody)}
          onBlur={() => setInfoTip(null)}
          className="mt-2 grid shrink-0 cursor-help grid-cols-2 gap-y-2 divide-x divide-white/[0.08] rounded-[16px] border border-white/[0.07] bg-[#17171b] px-2.5 py-2.5 text-center outline-none transition hover:border-white/20 sm:grid-cols-4 sm:gap-y-0"
        >
          <div className="px-1">
            <p className="text-[11px] font-medium text-neutral-300">Base Log-Odds</p>
            <p className="tabular-nums mt-0.5 text-[15px] font-medium text-white">
              {baseLogOdds >= 0 ? '+' : ''}
              {baseLogOdds.toFixed(3)}
            </p>
            <p className="text-[11px] text-neutral-400">prior ({(baseProbability * 100).toFixed(1)}%)</p>
          </div>
          <div className="px-1">
            <p className="text-[11px] font-medium text-neutral-300">Risk Push</p>
            <p className="tabular-nums mt-0.5 text-[15px] font-medium text-[#ff7b5d]">
              +{positiveSum.toFixed(3)}
            </p>
            <p className="text-[11px] text-neutral-400">+log-odds</p>
          </div>
          <div className="px-1">
            <p className="text-[11px] font-medium text-neutral-300">Protective Pull</p>
            <p className="tabular-nums mt-0.5 text-[15px] font-medium text-[#4ade95]">
              {negativeSum.toFixed(3)}
            </p>
            <p className="text-[11px] text-neutral-400">&minus;log-odds</p>
          </div>
          <div className="px-1">
            <p className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-neutral-300">
              <span>Posterior Prob</span>
              <Info className="h-3 w-3 text-neutral-400" />
            </p>
            <p className="tabular-nums mt-0.5 text-[15px] font-semibold text-white">
              {targetProb !== undefined ? `${(targetProb * 100).toFixed(1)}%` : '—'}
            </p>
            <p className="tabular-nums text-[11px] text-neutral-400">
              &sigma;({netLogOdds >= 0 ? '+' : ''}
              {netLogOdds.toFixed(2)})
            </p>
          </div>
        </div>
      )}

      {/* Unclipped Feature Hover Tooltip */}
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
            className="pointer-events-none fixed z-50 w-72 rounded-2xl border border-white/15 bg-[#09090b]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <span className="truncate font-semibold text-white">
                {getFeatureLabel(feat.name)}
              </span>
              <span className="shrink-0 text-[11px] text-neutral-300">{feat.name}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
              <span className="text-neutral-300">Patient value</span>
              <span className="tabular-nums text-right font-semibold text-white">
                {formatPatientValue(feat.value)}
              </span>
              <span className="text-neutral-300">Cohort median/mode</span>
              <span className="tabular-nums text-right font-medium text-neutral-200">
                {baselineText}
              </span>
              <span className="text-neutral-300">Log-odds SHAP</span>
              <span
                className={`tabular-nums text-right font-semibold ${
                  Math.abs(shap) < 1e-4
                    ? 'text-neutral-300'
                    : shap >= 0
                      ? 'text-[#ff7b5d]'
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

      {/* Statistical Explanation Hover Tooltip (Baseline & Log-Odds Math) */}
      {infoTip && (() => {
        const placeAbove = infoTip.top >= 0;
        const yPx = Math.abs(infoTip.top);
        return (
          <div
            role="tooltip"
            style={{
              left: `${infoTip.left}px`,
              top: `${yPx}px`,
              transform: placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            }}
            className="pointer-events-none fixed z-50 w-80 rounded-2xl border border-white/15 bg-[#09090b]/95 px-3.5 py-3 text-xs shadow-2xl backdrop-blur-md"
          >
            <p className="font-semibold text-white">{infoTip.title}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-200">
              {infoTip.body}
            </p>
          </div>
        );
      })()}
    </div>
  );
}
