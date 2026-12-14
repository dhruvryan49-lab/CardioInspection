import { ShieldAlert } from 'lucide-react';

interface DisclaimerBannerProps {
  disclaimer?: string;
}

const DEFAULT_DISCLAIMER =
  'Clinical Decision-Support & Educational Use Only: Predictions represent ' +
  'model-estimated probabilities trained on retrospective clinical data and ' +
  'do not constitute a definitive medical diagnosis or replace clinical ' +
  'judgment, coronary angiography, or physician evaluation.';

export function DisclaimerBanner({ disclaimer }: DisclaimerBannerProps) {
  return (
    <div
      role="status"
      aria-label="Clinical Safety Disclaimer"
      className="border-b border-amber-500/30 bg-amber-950/35 px-4 py-2 text-xs text-amber-100/95"
    >
      <div className="mx-auto flex max-w-[1600px] items-start gap-2.5 sm:items-center">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400 sm:mt-0" />
        <p className="leading-relaxed">
          <span className="font-semibold text-amber-300">Clinical Safety Notice: </span>
          {disclaimer || DEFAULT_DISCLAIMER}
        </p>
      </div>
    </div>
  );
}
