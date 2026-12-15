import { useEffect, useRef } from 'react';

interface FluxCanvasProps {
  /** Incrementing nonce smoothly re-seeds the flux contour phase (wired to top-right reset control). */
  resetNonce?: number;
  className?: string;
}

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uPointerActive;
uniform float uVelocity;
uniform float uTime;
uniform float uSeed;
uniform float uResetPulse;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return value;
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = (vUv - 0.5) * vec2(aspect, 1.0);
  vec2 ptr = (uPointer - 0.5) * vec2(aspect, 1.0);

  // Subtle interactive fluid displacement around the user's pointer
  vec2 diff = uv - ptr;
  float dist = length(diff);
  float influence = exp(-dist * 2.6) * uPointerActive;
  vec2 dir = dist > 0.0005 ? diff / dist : vec2(0.0);
  vec2 swirl = vec2(-dir.y, dir.x);
  uv -= dir * influence * (0.14 + uVelocity * 0.12);
  uv += swirl * influence * (0.10 + uVelocity * 0.16);

  float t = uTime * 0.18 + uSeed;

  // Two-stage domain-warped FBM creating organic caustic contour loops
  vec2 q = vec2(
    fbm(uv * 1.45 + vec2(0.0, t * 0.45)),
    fbm(uv * 1.45 + vec2(5.2, 1.3) - vec2(t * 0.35, 0.0))
  );
  vec2 r = vec2(
    fbm(uv * 1.75 + 2.1 * q + vec2(1.7, 9.2) + t * 0.25),
    fbm(uv * 1.75 + 2.1 * q + vec2(8.3, 2.8) - t * 0.22)
  );
  float field = fbm(uv * 1.35 + 1.85 * r);

  // Multiple smooth contour isolines at varying frequencies
  float ridgeA = abs(sin((field + q.x * 0.12) * 14.5));
  float ridgeB = abs(sin((field * 1.35 - r.y * 0.15) * 9.5 + 1.2));

  // Crisp glowing filaments with soft inverse falloff (Flux caustic look)
  float lineA = smoothstep(0.11, 0.0, ridgeA);
  float bloomA = 0.011 / (ridgeA + 0.014);

  float lineB = smoothstep(0.08, 0.0, ridgeB);
  float bloomB = 0.006 / (ridgeB + 0.018);

  // Spatial modulation so thick bright ridges alternate with delicate hairlines
  float weightMask = smoothstep(0.28, 0.82, fbm(uv * 2.1 + r * 0.9 + t * 0.15));
  float intensity = (lineA * 0.48 + bloomA * 0.42) * mix(0.22, 1.0, weightMask)
                  + (lineB * 0.28 + bloomB * 0.24) * (1.0 - weightMask * 0.4);

  // Pointer & reset ripple brighten local contours smoothly
  intensity *= 1.0 + influence * (0.95 + uVelocity * 0.8);
  if (uResetPulse > 0.001) {
    float ring = exp(-pow((dist - (1.0 - uResetPulse) * 1.1) * 5.0, 2.0)) * uResetPulse;
    intensity += ring * 0.45;
  }

  // Keep overall ambiance subtle beneath matte Bento cards while glowing vividly in open gaps
  float edgeFade = smoothstep(1.35, 0.18, length(uv * vec2(0.75, 0.9)));
  float lum = clamp(intensity * (0.58 + 0.42 * edgeFade), 0.0, 1.0);
  vec3 col = mix(vec3(0.015, 0.016, 0.02), vec3(0.96, 0.97, 1.0), pow(lum, 1.18));

  fragColor = vec4(col, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Interactive pointer-reactive monochrome Flux contour shader background.
 * Uses a single lightweight WebGL2 quad pass on the fixed viewport void with passive
 * window pointer tracking so it never intercepts clicks or foreground OrbitControls.
 */
export function FluxCanvas({ resetNonce = 0, className = '' }: FluxCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seedTargetRef = useRef(0);
  const resetPulseRef = useRef(0);

  useEffect(() => {
    if (resetNonce > 0) {
      seedTargetRef.current += 2.35;
      resetPulseRef.current = 1;
    }
  }, [resetNonce]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });

    if (!gl) {
      return;
    }

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vert || !frag) {
      if (vert) gl.deleteShader(vert);
      if (frag) gl.deleteShader(frag);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      return;
    }
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      return;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uPointer = gl.getUniformLocation(program, 'uPointer');
    const uPointerActive = gl.getUniformLocation(program, 'uPointerActive');
    const uVelocity = gl.getUniformLocation(program, 'uVelocity');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uSeed = gl.getUniformLocation(program, 'uSeed');
    const uResetPulse = gl.getUniformLocation(program, 'uResetPulse');

    const pointer = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5, active: 0, targetActive: 0, vel: 0 };
    let currentSeed = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.floor(window.innerWidth * dpr));
      const height = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(window.innerWidth, 1);
      const ny = 1 - e.clientY / Math.max(window.innerHeight, 1);
      const dx = nx - pointer.targetX;
      const dy = ny - pointer.targetY;
      pointer.vel = Math.min(1.5, pointer.vel + Math.hypot(dx, dy) * 8.5);
      pointer.targetX = nx;
      pointer.targetY = ny;
      pointer.targetActive = 1;
    };

    const handlePointerLeave = () => {
      pointer.targetActive = 0;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const lerpAlpha = 1 - Math.exp(-9 * dt);
      pointer.x += (pointer.targetX - pointer.x) * lerpAlpha;
      pointer.y += (pointer.targetY - pointer.y) * lerpAlpha;
      pointer.active += (pointer.targetActive - pointer.active) * (1 - Math.exp(-4 * dt));
      pointer.vel *= Math.exp(-5.5 * dt);
      currentSeed += (seedTargetRef.current - currentSeed) * (1 - Math.exp(-4.5 * dt));
      resetPulseRef.current *= Math.exp(-3.2 * dt);

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform2f(uPointer, pointer.x, pointer.y);
      gl.uniform1f(uPointerActive, pointer.active);
      gl.uniform1f(uVelocity, pointer.vel);
      gl.uniform1f(uTime, prefersReducedMotion ? 1.5 : ts * 0.001);
      gl.uniform1f(uSeed, currentSeed);
      gl.uniform1f(uResetPulse, resetPulseRef.current);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 h-full w-full ${className}`}
    />
  );
}
