import type { CSSProperties, ReactNode } from 'react';

interface ShinyTextProps {
  children: ReactNode;
  disabled?: boolean;
  speedSeconds?: number;
  className?: string;
}

/**
 * React Bits style ShinyText highlight (TypeScript + Tailwind).
 * Passes a subtle luminous metallic sheen across inline status labels.
 */
export function ShinyText({
  children,
  disabled = false,
  speedSeconds = 4.2,
  className = '',
}: ShinyTextProps) {
  if (disabled) {
    return <span className={className}>{children}</span>;
  }

  const style: CSSProperties & { '--shiny-duration': string } = {
    backgroundImage:
      'linear-gradient(115deg, rgba(167, 243, 208, 0.85) 35%, rgba(255, 255, 255, 0.98) 50%, rgba(167, 243, 208, 0.85) 65%)',
    color: 'transparent',
    '--shiny-duration': `${speedSeconds}s`,
  };

  return (
    <span className={`cardio-shiny-text inline-flex items-center ${className}`} style={style}>
      {children}
    </span>
  );
}
