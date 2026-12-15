import { useEffect, useRef, useState } from 'react';

interface CountUpProps {
  to: number;
  from?: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

/**
 * React Bits style smooth CountUp telemetry counter (TypeScript + Tailwind).
 * Interpolates from the previously displayed value to the new target over ~duration seconds.
 */
export function CountUp({
  to,
  from,
  duration = 0.5,
  decimals = 1,
  prefix = '',
  suffix = '',
  className = '',
}: CountUpProps) {
  const initial = from ?? to;
  const [displayValue, setDisplayValue] = useState<number>(initial);
  const currentRef = useRef<number>(initial);

  useEffect(() => {
    if (!Number.isFinite(to)) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || duration <= 0) {
      currentRef.current = to;
      setDisplayValue(to);
      return;
    }

    const startValue = currentRef.current;
    if (Math.abs(to - startValue) < 1e-6) {
      currentRef.current = to;
      setDisplayValue(to);
      return;
    }

    const durationMs = Math.max(80, duration * 1000);
    let frameId = 0;
    let startTime: number | null = null;

    const step = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
      }
      const elapsed = timestamp - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Smooth cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startValue + (to - startValue) * eased;
      currentRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = to;
        setDisplayValue(to);
      }
    };

    frameId = window.requestAnimationFrame(step);
    return () => {
      if (frameId) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [to, duration]);

  const formatted = Number.isFinite(displayValue)
    ? displayValue.toFixed(decimals)
    : (0).toFixed(decimals);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
