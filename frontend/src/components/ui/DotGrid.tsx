import { useEffect, useRef } from 'react';

interface DotGridProps {
  dotSize?: number;
  gap?: number;
  baseColor?: string;
  activeColor?: string;
  proximity?: number;
  className?: string;
}

interface HexRgb {
  r: number;
  g: number;
  b: number;
}

function parseHexRgb(hex: string): HexRgb {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) {
    return { r: 56, g: 189, b: 248 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * React Bits style interactive DotGrid (TypeScript + Tailwind).
 * Renders a lightweight HTML5 Canvas dot matrix that softly illuminates dots near
 * the pointer via window tracking so foreground WebGL OrbitControls stay unobstructed.
 */
export function DotGrid({
  dotSize = 1.6,
  gap = 22,
  baseColor = '#1e293b',
  activeColor = '#38bdf8',
  proximity = 120,
  className = '',
}: DotGridProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -9999,
    y: -9999,
    active: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const baseRgb = parseHexRgb(baseColor);
    const activeRgb = parseHexRgb(activeColor);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let rafId = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) {
        return;
      }
      const rect = parent.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const cols = Math.ceil(width / gap);
      const rows = Math.ceil(height / gap);
      const offsetX = (width - (cols - 1) * gap) * 0.5;
      const offsetY = (height - (rows - 1) * gap) * 0.5;
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;
      const isActive = pointerRef.current.active && !prefersReducedMotion;
      const proxSq = proximity * proximity;

      for (let r = 0; r < rows; r += 1) {
        const y = offsetY + r * gap;
        for (let c = 0; c < cols; c += 1) {
          const x = offsetX + c * gap;
          let factor = 0;
          if (isActive) {
            const dx = x - px;
            const dy = y - py;
            const distSq = dx * dx + dy * dy;
            if (distSq < proxSq) {
              factor = 1 - Math.sqrt(distSq) / proximity;
            }
          }

          const red = Math.round(baseRgb.r + (activeRgb.r - baseRgb.r) * factor);
          const green = Math.round(baseRgb.g + (activeRgb.g - baseRgb.g) * factor);
          const blue = Math.round(baseRgb.b + (activeRgb.b - baseRgb.b) * factor);
          const alpha = 0.42 + factor * 0.48;
          const radius = dotSize + factor * 0.9;

          ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const scheduleDraw = () => {
      if (rafId) {
        return;
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        draw();
      });
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left - proximity &&
        e.clientX <= rect.right + proximity &&
        e.clientY >= rect.top - proximity &&
        e.clientY <= rect.bottom + proximity;
      if (inside) {
        pointerRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        };
      } else {
        pointerRef.current.active = false;
      }
      scheduleDraw();
    };

    const handlePointerLeave = () => {
      pointerRef.current.active = false;
      scheduleDraw();
    };

    resize();
    draw();

    const observer = new ResizeObserver(() => {
      resize();
      draw();
    });
    if (canvas.parentElement) {
      observer.observe(canvas.parentElement);
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', handlePointerLeave);

    return () => {
      observer.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', handlePointerLeave);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [dotSize, gap, baseColor, activeColor, proximity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
