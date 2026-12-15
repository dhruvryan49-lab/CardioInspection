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
    <footer
      role="contentinfo"
      aria-label="Clinical Safety Disclaimer"
      className="relative z-10 border-t border-white/[0.06] bg-[#060607]/85 px-4 py-3 text-[11px] text-neutral-500 backdrop-blur-sm"
    >
      <div className="mx-auto max-w-[1440px] leading-relaxed">
        <span className="font-medium text-neutral-400">Clinical Notice: </span>
        {disclaimer || DEFAULT_DISCLAIMER}
      </div>
    </footer>
  );
}
