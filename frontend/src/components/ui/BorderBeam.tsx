import type { CSSProperties } from 'react';

interface BorderBeamProps {
  colorFrom?: string;
  colorTo?: string;
  durationSeconds?: number;
  borderWidth?: number;
  className?: string;
}

/**
 * Self-contained light-spiral BorderBeam perimeter trace (TypeScript + Tailwind).
 * Animates a luminous conic arc exclusively along the container border using CSS mask exclusion.
 */
export function BorderBeam({
  colorFrom = '#38bdf8',
  colorTo = '#fb7185',
  durationSeconds = 3.2,
  borderWidth = 1.5,
  className = '',
}: BorderBeamProps) {
  const maskStyle: CSSProperties = {
    padding: `${borderWidth}px`,
    WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
    WebkitMaskComposite: 'xor',
    mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
    maskComposite: 'exclude',
  };

  const conicStyle: CSSProperties = {
    background: `conic-gradient(from 0deg, transparent 0deg, transparent 225deg, ${colorFrom} 285deg, #ffffff 318deg, ${colorTo} 348deg, transparent 360deg)`,
    animation: `spin ${durationSeconds}s linear infinite`,
  };

  return (
    <div
      aria-hidden="true"
      style={maskStyle}
      className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`}
    >
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          style={conicStyle}
          className="aspect-square w-[220%] shrink-0 motion-reduce:animate-none"
        />
      </div>
    </div>
  );
}
