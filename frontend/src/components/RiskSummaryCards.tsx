import { Activity, HeartPulse } from 'lucide-react';
import type {
  PredictResponse,
  SchemaResponse,
  TargetName,
  TargetPrediction,
  VesselName,
} from '../types/api';
import { getRiskBarHex, getRiskTierBadgeClasses } from '../utils/riskColors';

interface RiskSummaryCardsProps {
  prediction: PredictResponse | null;
  schema: SchemaResponse | null;
  selectedTarget: TargetName;
  onSelectTarget: (target: TargetName) => void;
}

const TARGET_SUBTITLES: Record<TargetName, string> = {
  Cath: 'Overall angiographic CAD risk',
  LAD: 'Left Anterior Descending territory',
  LCX: 'Left Circumflex territory',
  RCA: 'Right Coronary Artery territory',
};

function TargetCard({
  target,
  title,
  pred,
  positiveLabel,
  negativeLabel,
  isSelected,
  isPrimary,
  onSelect,
}: {
  target: TargetName;
  title: string;
  pred?: TargetPrediction;
  positiveLabel: string;
  negativeLabel: string;
  isSelected: boolean;
  isPrimary?: boolean;
  onSelect: () => void;
}) {
  const probability = pred?.probability ?? 0;
  const pct = (probability * 100).toFixed(1);
  const tier = pred?.risk_tier ?? 'low';
  const classText = pred ? (pred.prediction === 1 ? positiveLabel : negativeLabel) : 'Pending';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
        isSelected
          ? 'border-sky-400 bg-slate-900/95 ring-2 ring-sky-400/30'
          : 'border-slate-800 bg-slate-900/55 hover:border-slate-600 hover:bg-slate-900/85'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            {isPrimary ? (
              <HeartPulse className="h-4 w-4 text-sky-400" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span className="text-xs font-semibold tracking-wide text-slate-100">{title}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">{TARGET_SUBTITLES[target]}</p>
        </div>

        {pred && (
          <span
            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${getRiskTierBadgeClasses(
              tier,
            )}`}
          >
            {tier}
          </span>
        )}
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="tabular-nums text-2xl font-bold text-slate-50">
            {pred ? `${pct}%` : '—'}
          </span>
          <span className="text-[11px] font-medium text-slate-300">{classText}</span>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: pred ? `${Math.max(3, probability * 100)}%` : '0%',
              backgroundColor: getRiskBarHex(tier),
            }}
          />
        </div>
      </div>
    </button>
  );
}

export function RiskSummaryCards({
  prediction,
  schema,
  selectedTarget,
  onSelectTarget,
}: RiskSummaryCardsProps) {
  const vessels: VesselName[] = ['LAD', 'LCX', 'RCA'];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <TargetCard
        target="Cath"
        title="Overall CAD (Cath)"
        pred={prediction?.overall_cad}
        positiveLabel={schema?.targets.Cath.positive_class ?? 'CAD'}
        negativeLabel={schema?.targets.Cath.negative_class ?? 'Normal'}
        isSelected={selectedTarget === 'Cath'}
        isPrimary
        onSelect={() => onSelectTarget('Cath')}
      />

      {vessels.map((vessel) => (
        <TargetCard
          key={vessel}
          target={vessel}
          title={schema?.targets[vessel].label ?? `${vessel} Stenosis`}
          pred={prediction?.vessels[vessel]}
          positiveLabel={schema?.targets[vessel].positive_class ?? 'Stenotic'}
          negativeLabel={schema?.targets[vessel].negative_class ?? 'Normal'}
          isSelected={selectedTarget === vessel}
          onSelect={() => onSelectTarget(vessel)}
        />
      ))}
    </div>
  );
}
