import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type {
  PredictResponse,
  RiskTier,
  SchemaResponse,
  TargetName,
  TargetPrediction,
  VesselName,
} from '../types/api';
import { getRiskBarHex } from '../utils/riskColors';
import { OdometerDigits } from './ui/OdometerDigits';
import { SpotlightCard } from './ui/SpotlightCard';

interface RiskSummaryCardsProps {
  prediction: PredictResponse | null;
  baselinePrediction?: PredictResponse | null;
  schema: SchemaResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
}

const TARGET_ORDER: TargetName[] = ['Cath', 'LAD', 'LCX', 'RCA'];

const TARGET_SHORT_LABELS: Record<TargetName, string> = {
  Cath: 'Overall',
  LAD: 'LAD',
  LCX: 'LCX',
  RCA: 'RCA',
};

const TARGET_DESCRIPTIONS: Record<TargetName, string> = {
  Cath: 'Overall coronary disease',
  LAD: 'Anterior descending territory',
  LCX: 'Left circumflex territory',
  RCA: 'Right coronary territory',
};

function getPredictionForTarget(
  response: PredictResponse | null | undefined,
  target: TargetName,
): TargetPrediction | undefined {
  if (!response) {
    return undefined;
  }
  return target === 'Cath' ? response.overall_cad : response.vessels[target];
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function getArcColorOnCobalt(tier: RiskTier, index: number): string {
  if (tier === 'high') {
    return '#ffffff';
  }
  if (index === 0) {
    return '#ffffff';
  }
  return tier === 'moderate' ? '#fde047' : '#bfdbfe';
}

export function RiskSummaryCards({
  prediction,
  baselinePrediction,
  schema,
  selectedTarget,
  onSelectTarget,
}: RiskSummaryCardsProps) {
  const vessels: VesselName[] = ['LAD', 'LCX', 'RCA'];
  const overallPred = prediction?.overall_cad;
  const overallPct = (overallPred?.probability ?? 0) * 100;
  const cobaltFocused = selectedTarget === 'Cath';

  // Active target stats for Card 2 (Territory Deviation)
  const activePred = getPredictionForTarget(prediction, selectedTarget);
  const activeBaseline = getPredictionForTarget(baselinePrediction, selectedTarget);
  const activeProb = activePred?.probability ?? 0;
  const baselineProb = activeBaseline?.probability ?? activeProb;
  const deltaPct = (activeProb - baselineProb) * 100;
  const absDelta = Math.abs(deltaPct);
  const isHigherRisk = deltaPct >= 0.05;
  const isLowerRisk = deltaPct <= -0.05;

  const positiveLabel =
    selectedTarget === 'Cath'
      ? schema?.targets.Cath.positive_class ?? 'CAD'
      : schema?.targets[selectedTarget].positive_class ?? 'Stenotic';
  const negativeLabel =
    selectedTarget === 'Cath'
      ? schema?.targets.Cath.negative_class ?? 'Normal'
      : schema?.targets[selectedTarget].negative_class ?? 'Normal';
  const activeClassText = activePred
    ? activePred.prediction === 1
      ? positiveLabel
      : negativeLabel
    : 'Pending';

  // Build comparative SVG coordinates inside the Coral inner chart subcard (280 x 112 viewBox)
  const chartW = 280;
  const chartH = 108;
  const padX = 24;
  const padTop = 18;
  const padBottom = 22;
  const plotH = chartH - padTop - padBottom;
  const stepX = (chartW - padX * 2) / (TARGET_ORDER.length - 1);

  const chartPoints = TARGET_ORDER.map((t, idx) => {
    const p = getPredictionForTarget(prediction, t)?.probability ?? 0.25;
    const b = getPredictionForTarget(baselinePrediction, t)?.probability ?? p;
    const x = padX + idx * stepX;
    const yPatient = padTop + (1 - Math.min(1, Math.max(0, p))) * plotH;
    const yMedian = padTop + (1 - Math.min(1, Math.max(0, b))) * plotH;
    return { target: t, x, yPatient, yMedian, p, b };
  });

  const patientLinePath = chartPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.yPatient.toFixed(1)}`)
    .join(' ');
  const patientAreaPath = `${patientLinePath} L ${chartPoints[chartPoints.length - 1].x.toFixed(
    1,
  )} ${(chartH - padBottom).toFixed(1)} L ${chartPoints[0].x.toFixed(1)} ${(
    chartH - padBottom
  ).toFixed(1)} Z`;
  const medianLinePath = chartPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.yMedian.toFixed(1)}`)
    .join(' ');

  const activePoint =
    chartPoints.find((pt) => pt.target === selectedTarget) ?? chartPoints[0];

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {/* Card 1: Coronary Health Concentric Multi-Ring Gauge (Ref Images 2 & 4) */}
      <SpotlightCard
        spotlightColor={
          cobaltFocused ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.07)'
        }
        className={`flex flex-col justify-between rounded-[22px] border p-5 transition-colors duration-300 ${
          cobaltFocused
            ? 'border-[#4d8eff]/60 bg-[#1668ff] text-white shadow-[0_18px_45px_rgba(22,104,255,0.28)]'
            : 'border-white/[0.07] bg-[#111112]/92 text-neutral-100 shadow-[0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-md'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p
              className={`text-[13px] font-medium ${
                cobaltFocused ? 'text-blue-100/90' : 'text-neutral-400'
              }`}
            >
              Coronary Health
            </p>
            <div className="mt-1.5 flex items-baseline gap-2.5">
              {overallPred ? (
                <OdometerDigits
                  value={overallPct}
                  decimals={1}
                  suffix="%"
                  className="text-4xl font-light tracking-tight text-white"
                />
              ) : (
                <span className="tabular-nums text-4xl font-light text-white">—</span>
              )}
              {overallPred && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    cobaltFocused
                      ? 'bg-white/15 text-white'
                      : overallPred.risk_tier === 'high'
                        ? 'bg-[#ff4d24]/20 text-[#ff7959]'
                        : overallPred.risk_tier === 'moderate'
                          ? 'bg-[#f4c41f]/20 text-[#f7d44c]'
                          : 'bg-[#2dd47e]/20 text-[#4ade95]'
                  }`}
                >
                  {overallPred.prediction === 1 ? 'CAD risk' : 'Low CAD'}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTarget('Cath')}
            title="Focus Overall CAD (Cath)"
            aria-label="Focus Overall CAD"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition hover:scale-105 ${
              cobaltFocused
                ? 'border-white/25 bg-white/15 text-white hover:bg-white/25'
                : 'border-white/10 bg-[#1a1a1d] text-neutral-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>

        {/* Concentric Semi-Circular Radial Rings + Horizontal Leader Selectors */}
        <div className="mt-3 flex flex-col gap-2">
          <div className="relative mx-auto w-full max-w-[240px]">
            <svg
              viewBox="0 0 220 128"
              className="w-full overflow-visible"
              role="img"
              aria-label="Concentric coronary vessel risk gauge"
            >
              <defs>
                <pattern
                  id="coronary-arc-hatch"
                  width="6"
                  height="6"
                  patternTransform="rotate(-45 0 0)"
                  patternUnits="userSpaceOnUse"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="6"
                    stroke={cobaltFocused ? '#ffffff' : '#e4e4e7'}
                    strokeWidth="2.4"
                    strokeOpacity={cobaltFocused ? '0.88' : '0.72'}
                  />
                </pattern>
              </defs>

              {vessels.map((vessel, idx) => {
                const pred = prediction?.vessels[vessel];
                const prob = pred?.probability ?? 0.25;
                const tier = pred?.risk_tier ?? 'low';
                const radius = 84 - idx * 19;
                const cx = 114;
                const cy = 112;
                const startDeg = 180;
                const maxSweep = 225;
                const endTrack = startDeg + maxSweep;
                const sweep = Math.max(14, prob * maxSweep);
                const endValue = startDeg + sweep;

                const isVesselSelected = selectedTarget === vessel;
                const strokeColor = cobaltFocused
                  ? idx === 2 && tier === 'low'
                    ? 'url(#coronary-arc-hatch)'
                    : getArcColorOnCobalt(tier, idx)
                  : idx === 2 && tier === 'low'
                    ? 'url(#coronary-arc-hatch)'
                    : getRiskBarHex(tier);

                return (
                  <g
                    key={vessel}
                    onClick={() => onSelectTarget(vessel)}
                    className="cursor-pointer transition-opacity hover:opacity-95"
                  >
                    <path
                      d={describeArc(cx, cy, radius, startDeg, endTrack)}
                      fill="none"
                      stroke={cobaltFocused ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)'}
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                    <path
                      d={describeArc(cx, cy, radius, startDeg, endValue)}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isVesselSelected ? '13.5' : '12'}
                      strokeLinecap="round"
                      className="transition-all duration-500"
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="space-y-1.5 pt-1">
            {vessels.map((vessel) => {
              const pred = prediction?.vessels[vessel];
              const pct = pred ? `${(pred.probability * 100).toFixed(1)}%` : '—';
              const isSelected = selectedTarget === vessel;
              const tier = pred?.risk_tier ?? 'low';

              return (
                <button
                  key={vessel}
                  type="button"
                  onClick={() => onSelectTarget(vessel)}
                  className={`group flex w-full items-center gap-2.5 rounded-full px-2.5 py-1 text-left transition ${
                    isSelected
                      ? cobaltFocused
                        ? 'bg-white/20 text-white'
                        : 'bg-white/[0.08] text-white'
                      : cobaltFocused
                        ? 'text-blue-50/85 hover:bg-white/10'
                        : 'text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-100'
                  }`}
                >
                  <span
                    className={`w-10 text-xs font-medium ${
                      isSelected ? 'text-white' : cobaltFocused ? 'text-blue-50' : 'text-neutral-300'
                    }`}
                  >
                    {vessel}
                  </span>
                  <span
                    className={`h-px flex-1 ${
                      cobaltFocused ? 'bg-white/25' : 'bg-white/[0.09]'
                    }`}
                  />
                  <span
                    className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/40"
                    style={{
                      backgroundColor: cobaltFocused ? '#ffffff' : getRiskBarHex(tier),
                    }}
                  />
                  <span className="tabular-nums w-12 text-right text-xs font-medium text-white">
                    {pct}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </SpotlightCard>

      {/* Card 2: Territory Deviation + Vibrant Coral Trajectory Subcard (Ref Image 2) */}
      <SpotlightCard
        spotlightColor="rgba(255, 77, 36, 0.14)"
        className="flex flex-col justify-between rounded-[22px] border border-white/[0.07] bg-[#111112]/92 p-5 text-neutral-100 shadow-[0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-md"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[13px] font-medium text-neutral-400">
                Territory Deviation &middot; {TARGET_SHORT_LABELS[selectedTarget]}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                {activePred ? (
                  <OdometerDigits
                    value={activeProb * 100}
                    decimals={1}
                    suffix="%"
                    className="text-4xl font-light tracking-tight text-white"
                  />
                ) : (
                  <span className="tabular-nums text-4xl font-light text-white">—</span>
                )}

                {activePred && baselinePrediction && (
                  <span
                    className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isLowerRisk
                        ? 'bg-[#2dd47e] text-emerald-950'
                        : isHigherRisk
                          ? 'bg-[#ff4d24] text-white'
                          : 'bg-white/10 text-neutral-300'
                    }`}
                  >
                    {isLowerRisk ? (
                      <ArrowDownRight className="h-3 w-3" />
                    ) : (
                      <ArrowUpRight className="h-3 w-3" />
                    )}
                    {deltaPct >= 0.05 ? '+' : ''}
                    {deltaPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            <span className="rounded-full border border-white/10 bg-[#18181b] px-3 py-1 text-[11px] font-medium text-neutral-300">
              {activeClassText}
            </span>
          </div>

          <p className="mt-2.5 text-[12px] leading-relaxed text-neutral-400">
            {TARGET_DESCRIPTIONS[selectedTarget]} risk is{' '}
            <span className="font-semibold text-white">
              {absDelta < 0.05
                ? 'aligned with'
                : `${absDelta.toFixed(1)}% ${isHigherRisk ? 'above' : 'below'}`}
            </span>{' '}
            the median cohort profile.
          </p>
        </div>

        {/* Vibrant Coral Subcard matching "Performance Deviation" in Image 2 */}
        <div className="mt-4 overflow-hidden rounded-[16px] bg-[#ff4d24] p-3.5 text-white shadow-inner">
          <div className="mb-1 flex items-center justify-end gap-3 text-[10px] font-medium text-white/90">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-[#fde047]" />
              Median
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-white" />
              Patient
            </span>
          </div>

          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full overflow-visible"
            role="img"
            aria-label="Territory risk comparison against cohort median"
          >
            <defs>
              <pattern
                id="coral-hatch"
                width="6"
                height="6"
                patternTransform="rotate(-45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke="#ffffff"
                  strokeWidth="1.6"
                  strokeOpacity="0.45"
                />
              </pattern>
            </defs>

            {/* Hatched area under patient posterior curve */}
            <path d={patientAreaPath} fill="url(#coral-hatch)" />

            {/* Cohort median curve in warm marigold yellow */}
            <path
              d={medianLinePath}
              fill="none"
              stroke="#fde047"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Patient curve in crisp white */}
            <path
              d={patientLinePath}
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Vertical dashed guide at active target */}
            <line
              x1={activePoint.x}
              y1={Math.min(activePoint.yPatient, activePoint.yMedian)}
              x2={activePoint.x}
              y2={chartH - padBottom}
              stroke="#ffffff"
              strokeOpacity="0.45"
              strokeDasharray="2.5 2.5"
              strokeWidth="1"
            />

            {/* Interactive target nodes & X-axis labels */}
            {chartPoints.map((pt) => {
              const isCurrent = pt.target === selectedTarget;
              return (
                <g
                  key={pt.target}
                  onClick={() => onSelectTarget(pt.target)}
                  className="cursor-pointer"
                >
                  <rect
                    x={pt.x - 22}
                    y={0}
                    width={44}
                    height={chartH}
                    fill="transparent"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.yMedian}
                    r={isCurrent ? 3.8 : 2.5}
                    fill="#ff4d24"
                    stroke="#fde047"
                    strokeWidth="2"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.yPatient}
                    r={isCurrent ? 4.4 : 2.8}
                    fill={isCurrent ? '#09090b' : '#ff4d24'}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={pt.x}
                    y={chartH - 4}
                    textAnchor="middle"
                    fill="#ffffff"
                    fillOpacity={isCurrent ? '1' : '0.78'}
                    fontSize="10"
                    fontWeight={isCurrent ? '700' : '500'}
                  >
                    {TARGET_SHORT_LABELS[pt.target]}
                  </text>
                </g>
              );
            })}

            {/* Dark pill callout over selected point (like -20.75% in Ref Image 2) */}
            {activePred && (
              <g
                transform={`translate(${Math.min(
                  chartW - 34,
                  Math.max(34, activePoint.x),
                ).toFixed(1)}, ${Math.max(14, activePoint.yPatient - 14).toFixed(1)})`}
                className="pointer-events-none"
              >
                <rect
                  x="-26"
                  y="-10"
                  width="52"
                  height="18"
                  rx="9"
                  fill="#09090b"
                />
                <text
                  x="0"
                  y="2.5"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="9.5"
                  fontWeight="600"
                >
                  {(activePoint.p * 100).toFixed(1)}%
                </text>
              </g>
            )}
          </svg>
        </div>
      </SpotlightCard>
    </div>
  );
}
