import {
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  spotlightSize?: number;
  onClick?: () => void;
  ariaPressed?: boolean;
}

/**
 * React Bits style cursor-tracking SpotlightCard (TypeScript + Tailwind).
 * Tracks local pointer coordinates and blends a soft radial glow under card content.
 */
export function SpotlightCard({
  children,
  className = '',
  spotlightColor = 'rgba(255, 255, 255, 0.08)',
  spotlightSize = 260,
  onClick,
  ariaPressed,
}: SpotlightCardProps) {
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const divRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  const updatePointer = (clientX: number, clientY: number) => {
    const el = onClick ? containerRef.current : divRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    setPosition({
      x: clientX - rect.left,
      y: clientY - rect.top,
    });
  };

  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    updatePointer(e.clientX, e.clientY);
  };

  const handleMouseEnter = (e: MouseEvent<HTMLElement>) => {
    updatePointer(e.clientX, e.clientY);
    setOpacity(1);
  };

  const handleMouseLeave = () => {
    setOpacity(0);
  };

  const handleFocus = (e: FocusEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setPosition({ x: rect.width / 2, y: rect.height / 2 });
    setOpacity(0.55);
  };

  const handleBlur = () => {
    setOpacity(0);
  };

  const spotlightOverlay = (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-px rounded-[inherit] transition-opacity duration-300"
      style={{
        opacity,
        background: `radial-gradient(${spotlightSize}px circle at ${position.x}px ${position.y}px, ${spotlightColor}, transparent 72%)`,
      }}
    />
  );

  if (onClick) {
    return (
      <button
        ref={containerRef}
        type="button"
        onClick={onClick}
        aria-pressed={ariaPressed}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className={`relative overflow-hidden ${className}`}
      >
        {spotlightOverlay}
        <div className="relative z-10 flex h-full w-full flex-col justify-between">
          {children}
        </div>
      </button>
    );
  }

  return (
    <div
      ref={divRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden ${className}`}
    >
      {spotlightOverlay}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
