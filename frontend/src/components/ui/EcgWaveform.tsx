import { useEffect, useRef } from 'react';

interface EcgWaveformProps {
  bpm: number;
  paused?: boolean;
  className?: string;
}

/**
 * Evaluates a physiological single-cycle P-QRS-T ECG deflection in [-0.35, 1.0]
 * for normalized cardiac phase u in [0, 1).
 */
function evaluatePQRST(u: number): number {
  // Atrial depolarization (P wave)
  const pWave = 0.14 * Math.exp(-Math.pow((u - 0.14) / 0.036, 2));
  // Septal Q dip
  const qDip = -0.14 * Math.exp(-Math.pow((u - 0.225) / 0.011, 2));
  // Ventricular depolarization (sharp R peak)
  const rSpike = 1.0 * Math.exp(-Math.pow((u - 0.25) / 0.012, 2));
  // S wave nadir
  const sDip = -0.26 * Math.exp(-Math.pow((u - 0.278) / 0.013, 2));
  // Ventricular repolarization (T wave)
  const tWave = 0.24 * Math.exp(-Math.pow((u - 0.44) / 0.052, 2));
  return pWave + qDip + rSpike + sDip + tWave;
}

/**
 * Live scrolling HTML5 Canvas ECG monitor synchronized to patient Pulse Rate (bpm).
 */
export function EcgWaveform({ bpm, paused = false, className = '' }: EcgWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bpmRef = useRef<number>(bpm);
  const pausedRef = useRef<boolean>(paused);

  bpmRef.current = bpm;
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 104;
    let height = 30;
    let rafId = 0;
    let phaseTime = 0;
    let lastTs: number | null = null;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(72, Math.floor(rect.width || 104));
      height = Math.max(22, Math.floor(rect.height || 30));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);

      const safeBpm = Number.isFinite(bpmRef.current)
        ? Math.max(40, Math.min(160, bpmRef.current))
        : 70;
      const beatsPerSec = safeBpm / 60;
      // Show ~1.8 seconds across the strip for crisp 2-beat cadence at 70 bpm
      const windowSec = 1.8;
      const baselineY = height * 0.67;
      const amp = height * 0.56;

      // Subtle telemetry baseline reference
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, baselineY);
      ctx.lineTo(width, baselineY);
      ctx.stroke();

      const steps = Math.max(60, Math.floor(width * 1.2));
      const traceRgb = pausedRef.current ? '148, 163, 184' : '52, 211, 153';

      // Draw fading phosphor trace segments left-to-right
      let prevX = 0;
      let prevY = baselineY;
      for (let i = 0; i <= steps; i += 1) {
        const tNorm = i / steps;
        const x = tNorm * width;
        const sampleTime = phaseTime - (1 - tNorm) * windowSec;
        const rawCycle = sampleTime * beatsPerSec;
        const cyclePhase = rawCycle - Math.floor(rawCycle);
        const y = baselineY - evaluatePQRST(cyclePhase) * amp;

        if (i > 0) {
          const fade = Math.pow(tNorm, 1.35);
          ctx.strokeStyle = `rgba(${traceRgb}, ${(0.12 + 0.85 * fade).toFixed(3)})`;
          ctx.lineWidth = pausedRef.current ? 1.2 : 1.55;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        prevX = x;
        prevY = y;
      }

      // Leading live systolic dot at right edge
      const headAlpha = pausedRef.current ? 0.5 : 0.95;
      ctx.fillStyle = `rgba(${pausedRef.current ? '148, 163, 184' : '110, 231, 183'}, ${headAlpha})`;
      ctx.beginPath();
      ctx.arc(Math.max(2, width - 2), prevY, 2.1, 0, Math.PI * 2);
      ctx.fill();
    };

    const tick = (ts: number) => {
      if (lastTs === null) {
        lastTs = ts;
      }
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (!pausedRef.current && !prefersReducedMotion) {
        phaseTime += dt;
      }

      drawFrame();
      rafId = window.requestAnimationFrame(tick);
    };

    resize();
    drawFrame();

    const observer = new ResizeObserver(() => {
      resize();
      drawFrame();
    });
    observer.observe(canvas);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      observer.disconnect();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Live ECG waveform at ${Math.round(bpm)} bpm${paused ? ' (paused)' : ''}`}
      className={`h-7 w-24 shrink-0 sm:w-28 ${className}`}
    />
  );
}
