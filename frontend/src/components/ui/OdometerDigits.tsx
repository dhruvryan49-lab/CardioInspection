interface OdometerDigitsProps {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}

const DIGIT_SLOTS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function RollingDigit({ digit }: { digit: number }) {
  return (
    <span className="relative inline-block h-[1.15em] w-[0.62em] overflow-hidden align-top leading-[1.15em]">
      <span
        className="flex flex-col transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ transform: `translate3d(0, -${digit * 10}%, 0)` }}
      >
        {DIGIT_SLOTS.map((slot) => (
          <span key={slot} className="block h-[1.15em] text-center leading-[1.15em]">
            {slot}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Vertical rolling odometer digit readout (TypeScript + Tailwind).
 * Smoothly scrolls individual digit reels whenever telemetry percentages update.
 */
export function OdometerDigits({
  value,
  decimals = 1,
  suffix = '%',
  className = '',
}: OdometerDigitsProps) {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const formatted = safeValue.toFixed(decimals);
  const chars = formatted.split('');

  return (
    <span
      className={`tabular-nums inline-flex items-center leading-[1.15em] ${className}`}
      aria-label={`${formatted}${suffix}`}
    >
      {chars.map((char, idx) => {
        const positionFromEnd = chars.length - 1 - idx;
        if (char >= '0' && char <= '9') {
          return <RollingDigit key={`pos-${positionFromEnd}`} digit={Number(char)} />;
        }
        return (
          <span key={`sym-${positionFromEnd}`} className="inline-block leading-[1.15em]">
            {char}
          </span>
        );
      })}
      {suffix ? <span className="ml-0.5 leading-[1.15em]">{suffix}</span> : null}
    </span>
  );
}
