import { useEffect, useRef } from 'react';
import type { CadenceWebAudioEngine } from '../audio/cadenceAudioEngine';

interface AirParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseSize: number;
  bandIndex: number;
  phaseOffset: number;
  isAccent: boolean;
}

interface PulseHaloCanvasProps {
  engine: CadenceWebAudioEngine;
  isPlaying: boolean;
  primaryColor: string;
  accentColor: string;
  showHaloRing?: boolean;
  paused?: boolean;
  className?: string;
}

/**
 * Direct HTML5 Canvas port of Cadence's HaloVisualizerView.swift:
 * 48 swirling air particles + radial energy aura + smooth closed Bezier FFT halo.
 */
export function PulseHaloCanvas({
  engine,
  isPlaying,
  primaryColor,
  accentColor,
  showHaloRing = true,
  paused = false,
  className = 'w-full h-full',
}: PulseHaloCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ isPlaying, primaryColor, accentColor, showHaloRing, paused });
  propsRef.current = { isPlaying, primaryColor, accentColor, showHaloRing, paused };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles: AirParticle[] = Array.from({ length: 40 }, (_, idx) => ({
      x: ((idx * 37) % 100) / 100,
      y: ((idx * 61 + 17) % 100) / 100,
      vx: (((idx % 7) - 3) * 0.004),
      vy: (((idx % 5) - 2) * 0.004),
      baseSize: 1.8 + (idx % 4) * 1.1,
      bandIndex: idx % 32,
      phaseOffset: (idx / 40) * Math.PI * 2,
      isAccent: idx % 3 === 0,
    }));

    let rafId = 0;
    let lastTime = performance.now();
    let lastDrawTime = 0;
    let prevBeat = 0;
    let cachedW = 300;
    let cachedH = 300;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      cachedW = Math.max(1, rect.width);
      cachedH = Math.max(1, rect.height);
      const dpr = cachedW > 640 ? 1 : Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(cachedW * dpr));
      const h = Math.max(1, Math.floor(cachedH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const draw = (nowMs: number) => {
      rafId = window.requestAnimationFrame(draw);

      const {
        isPlaying: playing,
        primaryColor: primary,
        accentColor: accent,
        showHaloRing: ring,
        paused: isPaused,
      } = propsRef.current;
      if (isPaused) return;

      const minInterval = cachedW > 640 ? 40 : playing ? 24 : 50;
      if (nowMs - lastDrawTime < minInterval) return;
      lastDrawTime = nowMs;

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
      lastTime = nowMs;
      const t = nowMs / 1000;

      const { bands, beat } = engine.getSpectrumFrame(t);
      const beatDelta = Math.max(0, beat - prevBeat);
      prevBeat = beat;

      const w = cachedW;
      const h = cachedH;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const minDim = Math.min(w, h);

      ctx.clearRect(0, 0, w, h);

      // Update air particles
      for (const p of particles) {
        const amp = bands[p.bandIndex] ?? 0;
        if (playing) {
          const dx = p.x - 0.5;
          const dy = p.y - 0.5;
          const dist = Math.max(0.06, Math.hypot(dx, dy));
          const nx = dx / dist;
          const ny = dy / dist;
          const swirl = t * 0.55 + p.phaseOffset + dist * 3.2;
          const airVx = Math.cos(swirl) * (0.022 + amp * 0.055);
          const airVy = Math.sin(swirl) * (0.022 + amp * 0.055) - 0.008;
          const gust = (beatDelta * 0.95 + beat * 0.06) / (dist * 1.6 + 0.25);
          p.vx = p.vx * 0.94 + airVx * 0.06 + (nx * gust - ny * gust * 0.45) * dt;
          p.vy = p.vy * 0.94 + airVy * 0.06 + (ny * gust + nx * gust * 0.45) * dt;
        } else {
          const driftX = Math.cos(t * 0.45 + p.phaseOffset) * 0.012;
          const driftY = Math.sin(t * 0.38 + p.phaseOffset * 1.3) * 0.012 - 0.006;
          p.vx = p.vx * 0.96 + driftX * 0.04;
          p.vy = p.vy * 0.96 + driftY * 0.04;
        }

        const speed = Math.hypot(p.vx, p.vy);
        if (speed > 0.42) {
          p.vx = (p.vx / speed) * 0.42;
          p.vy = (p.vy / speed) * 0.42;
        }
        p.x = (p.x + p.vx * dt + 1) % 1;
        p.y = (p.y + p.vy * dt + 1) % 1;
      }

      const baseR = minDim * (0.23 + beat * 0.042);
      const maxSpike = minDim * 0.095;
      const auraR = Math.max(20, baseR + maxSpike * 1.45);

      // Ambient radial aura
      const auraGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, auraR);
      auraGrad.addColorStop(0, `${primary}${Math.round(Math.min(0.45, 0.22 + beat * 0.18) * 255).toString(16).padStart(2, '0')}`);
      auraGrad.addColorStop(0.55, `${accent}${Math.round(Math.min(0.22, 0.08 + beat * 0.1) * 255).toString(16).padStart(2, '0')}`);
      auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Air particles
      for (const p of particles) {
        const amp = bands[p.bandIndex] ?? 0;
        const px = p.x * w;
        const py = p.y * h;
        const pSize = p.baseSize * (1 + amp * 0.55 + beat * 0.25);
        const alpha = Math.min(0.85, Math.max(0.14, 0.2 + amp * 0.42 + beat * 0.18));

        ctx.fillStyle = p.isAccent ? accent : '#FFFFFF';
        ctx.globalAlpha = alpha * 0.22;
        ctx.beginPath();
        ctx.arc(px, py, pSize * 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(px, py, pSize, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (ring && minDim > 40) {
        const n = bands.length;
        const vertices: { x: number; y: number }[] = [];
        for (let i = 0; i < n; i++) {
          const prev = bands[(i - 1 + n) % n];
          const cur = bands[i];
          const next = bands[(i + 1) % n];
          const smooth = prev * 0.22 + cur * 0.56 + next * 0.22;
          const r = baseR + smooth * maxSpike;
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          vertices.push({
            x: cx + Math.cos(angle) * r,
            y: cy + Math.sin(angle) * r,
          });
        }

        const buildClosedPath = () => {
          ctx.beginPath();
          const firstMidX = (vertices[n - 1].x + vertices[0].x) * 0.5;
          const firstMidY = (vertices[n - 1].y + vertices[0].y) * 0.5;
          ctx.moveTo(firstMidX, firstMidY);
          for (let i = 0; i < n; i++) {
            const p0 = vertices[i];
            const p1 = vertices[(i + 1) % n];
            const midX = (p0.x + p1.x) * 0.5;
            const midY = (p0.y + p1.y) * 0.5;
            ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
          }
          ctx.closePath();
        };

        const strokeGrad = ctx.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
        strokeGrad.addColorStop(0, primary);
        strokeGrad.addColorStop(0.5, accent);
        strokeGrad.addColorStop(1, '#ED87FF');

        // Soft outer glow stroke
        buildClosedPath();
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 7;
        ctx.globalAlpha = 0.22;
        ctx.stroke();

        // Crisp inner contour
        buildClosedPath();
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = 0.92;
        ctx.stroke();

        // Inner thin reference ring
        ctx.globalAlpha = 0.16;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 0.78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [engine]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="pulse-halo-canvas"
      className={className}
      aria-label="Real-time Pulse Halo audio visualizer"
    />
  );
}
