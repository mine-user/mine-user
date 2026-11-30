'use client';

import React, { useEffect, useRef } from 'react';
import type { BasicsProps } from '@/components/ui/types';

type IDetroitBackgroundProps = BasicsProps;
type Particle = { x: number; y: number; vx: number; vy: number; radius: number; phase: number; alpha: number };
const seeded = (initial: number) => {
  let seed = initial;
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
};

export const DetroitBackground: React.FC<IDetroitBackgroundProps> = () => {
  const node = useRef<HTMLDivElement>(null);
  const leftCanvas = useRef<HTMLCanvasElement>(null);
  const rightCanvas = useRef<HTMLCanvasElement>(null);
  const particlesCanvas = useRef<HTMLCanvasElement>(null);

  // Procedurally reconstruct the soft industrial/neon atmosphere.
  // No bitmap, image element, texture, or embedded image data is loaded.
  useEffect(() => {
    const left = leftCanvas.current;
    const right = rightCanvas.current;
    const lc = left?.getContext('2d');
    const rc = right?.getContext('2d');
    if (!left || !right || !lc || !rc) return;

    const paintLeft = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      const rand = seeded(713);
      const mobile = window.matchMedia('(max-width: 640px)').matches;
      const x = mobile ? -40 : -80;
      const y = -32;
      const rw = w * 0.35;
      const rh = h + 64;
      ctx.save();
      ctx.filter = 'blur(7px)';
      const bg = ctx.createLinearGradient(x, y, x + rw, y + rh);
      bg.addColorStop(0, '#29232a');
      bg.addColorStop(0.48, '#20202a');
      bg.addColorStop(1, '#151b25');
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, rw, rh);

      for (let i = 0; i < 7; i += 1) {
        const px = x + rw * (0.08 + i * 0.145);
        ctx.fillStyle = i % 2 ? 'rgba(7,12,20,.48)' : 'rgba(73,48,48,.18)';
        ctx.fillRect(px, y, rw * 0.045, rh);
      }
      ctx.fillStyle = 'rgba(9,13,21,.76)';
      ctx.fillRect(x + rw * 0.57, y + rh * 0.04, rw * 0.16, rh * 0.82);
      ctx.fillStyle = 'rgba(107,75,67,.24)';
      ctx.fillRect(x + rw * 0.79, y, rw * 0.035, rh * 0.9);

      const bars = [
        [0.00, 0.22, 0.18, 0.035], [0.00, 0.47, 0.14, 0.028],
        [0.66, 0.17, 0.22, 0.025], [0.48, 0.68, 0.16, 0.055],
        [0.61, 0.76, 0.19, 0.07], [0.42, 0.83, 0.12, 0.035],
      ];
      for (const [bx, by, bw, bh] of bars) {
        ctx.fillStyle = 'rgba(255,48,57,.82)';
        ctx.fillRect(x + rw * bx, y + rh * by, rw * bw, rh * bh);
        ctx.fillStyle = 'rgba(255,75,67,.24)';
        ctx.fillRect(x + rw * bx - 5, y + rh * by - 4, rw * bw + 10, rh * bh + 8);
      }
      for (let i = 0; i < 22; i += 1) {
        const px = x + rw * (0.42 + rand() * 0.43);
        const py = y + rh * (0.63 + rand() * 0.29);
        const size = 3 + rand() * 13;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,54,62,.78)' : 'rgba(207,44,53,.48)';
        ctx.fillRect(px, py, size, size * (0.55 + rand()));
      }

      const lamps = [[0.56, 0.16, 0.055], [0.39, 0.33, 0.045], [0.77, 0.29, 0.06], [0.48, 0.59, 0.025]];
      for (const [lx, ly, radius] of lamps) {
        const px = x + rw * lx;
        const py = y + rh * ly;
        const r = rw * radius;
        const glow = ctx.createRadialGradient(px, py, 1, px, py, r * 2.8);
        glow.addColorStop(0, 'rgba(255,236,219,.96)');
        glow.addColorStop(0.18, 'rgba(255,179,145,.42)');
        glow.addColorStop(1, 'rgba(255,125,100,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(px - r * 3, py - r * 3, r * 6, r * 6);
      }
      ctx.fillStyle = 'rgba(137,143,151,.30)';
      ctx.fillRect(x, y + rh * 0.88, rw, rh * 0.025);
      ctx.fillStyle = 'rgba(8,12,18,.56)';
      ctx.fillRect(x, y + rh * 0.92, rw, rh * 0.08);
      for (let i = 0; i < 150; i += 1) {
        ctx.fillStyle = 'rgba(205,211,219,' + (rand() * 0.055) + ')';
        ctx.fillRect(x + rand() * rw, y + rand() * rh, 1, 1);
      }
      ctx.restore();
    };

    const paintRight = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      const rand = seeded(1907);
      const mobile = window.matchMedia('(max-width: 640px)').matches;
      const x = w * (mobile ? 0.2 : 0.26);
      const y = -32;
      const rw = w * 0.8;
      const rh = h + 80;
      ctx.save();
      ctx.filter = 'blur(8px)';
      const bg = ctx.createLinearGradient(x, y, x + rw, y + rh * 0.2);
      bg.addColorStop(0, '#171d2b');
      bg.addColorStop(0.48, '#101d31');
      bg.addColorStop(1, '#06213a');
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, rw, rh);

      const wash = ctx.createRadialGradient(x + rw * 0.77, y + rh * 0.48, 0, x + rw * 0.77, y + rh * 0.48, rw * 0.82);
      wash.addColorStop(0, 'rgba(20,83,124,.35)');
      wash.addColorStop(1, 'rgba(5,13,28,0)');
      ctx.fillStyle = wash;
      ctx.fillRect(x, y, rw, rh);
      ctx.fillStyle = 'rgba(4,9,19,.52)';
      ctx.fillRect(x + rw * 0.34, y + rh * 0.08, rw * 0.5, rh * 0.19);
      ctx.fillStyle = 'rgba(2,7,16,.56)';
      ctx.fillRect(x + rw * 0.43, y + rh * 0.1, rw * 0.11, rh * 0.22);
      ctx.fillStyle = 'rgba(117,130,145,.18)';
      ctx.fillRect(x + rw * 0.035, y, rw * 0.012, rh);

      ctx.fillStyle = 'rgba(1,8,18,.62)';
      ctx.beginPath();
      ctx.moveTo(x + rw * 0.44, y + rh * 0.68);
      ctx.lineTo(x + rw * 0.62, y + rh * 0.68);
      ctx.lineTo(x + rw * 0.79, y + rh * 0.94);
      ctx.lineTo(x + rw * 0.49, y + rh * 0.94);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = 'rgba(0,7,17,' + (0.30 + i * 0.06) + ')';
        ctx.beginPath();
        ctx.moveTo(x + rw * (0.58 + i * 0.1), y + rh * 0.7);
        ctx.lineTo(x + rw * (0.68 + i * 0.1), y + rh * 0.7);
        ctx.lineTo(x + rw * (0.82 + i * 0.08), y + rh * 0.95);
        ctx.lineTo(x + rw * (0.68 + i * 0.08), y + rh * 0.95);
        ctx.closePath();
        ctx.fill();
      }

      const beam = ctx.createLinearGradient(x, y + rh * 0.81, x + rw, y + rh * 0.81);
      beam.addColorStop(0, 'rgba(71,151,190,0)');
      beam.addColorStop(0.35, 'rgba(88,171,207,.14)');
      beam.addColorStop(0.78, 'rgba(125,205,232,.58)');
      beam.addColorStop(1, 'rgba(65,143,190,.08)');
      ctx.fillStyle = beam;
      ctx.fillRect(x, y + rh * 0.805, rw, rh * 0.012);
      const haze = ctx.createLinearGradient(0, y + rh * 0.78, 0, y + rh * 0.86);
      haze.addColorStop(0, 'rgba(55,147,193,0)');
      haze.addColorStop(0.5, 'rgba(58,146,188,.09)');
      haze.addColorStop(1, 'rgba(55,147,193,0)');
      ctx.fillStyle = haze;
      ctx.fillRect(x, y + rh * 0.78, rw, rh * 0.08);
      for (let i = 0; i < 190; i += 1) {
        ctx.fillStyle = 'rgba(148,183,207,' + (rand() * 0.035) + ')';
        ctx.fillRect(x + rand() * rw, y + rand() * rh, 1, 1);
      }
      ctx.restore();
    };

    const render = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const canvas of [left, right]) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
      }
      lc.setTransform(dpr, 0, 0, dpr, 0, 0);
      rc.setTransform(dpr, 0, 0, dpr, 0, 0);
      lc.clearRect(0, 0, width, height);
      rc.clearRect(0, 0, width, height);
      paintLeft(lc, width, height);
      paintRight(rc, width, height);
    };
    const observer = new ResizeObserver(render);
    observer.observe(document.documentElement);
    window.addEventListener('resize', render, { passive: true });
    render();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', render);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let parallax: { destroy: () => void } | undefined;
    void import('parallax-js').then(({ default: Parallax }) => {
      if (cancelled || !node.current) return;
      parallax = new Parallax(node.current);
    });
    return () => { cancelled = true; parallax?.destroy(); };
  }, []);

  useEffect(() => {
    const element = particlesCanvas.current;
    const context = element?.getContext('2d', { alpha: true });
    if (!element || !context) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: -1000, y: -1000, down: false };
    let width = 0, height = 0, frame = 0, lastTime = 0;
    let particles: Particle[] = [];

    const createParticles = () => {
      const count = Math.max(42, Math.min(128, Math.round((width * height) / 15500)));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.12, vy: (Math.random() - 0.5) * 0.12,
        radius: Math.random() * 1.1 + 0.3, phase: Math.random() * Math.PI * 2,
        alpha: Math.random() * 0.18 + 0.06,
      }));
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const dx = p.x - pointer.x, dy = p.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 190) {
          const force = ((190 - distance) / 190) * 0.012 * (pointer.down ? 1 : 0.4);
          p.x += (dx / (distance || 1)) * force * 18;
          p.y += (dy / (distance || 1)) * force * 18;
        }
        if (!reducedMotion.matches) { p.x += p.vx; p.y += p.vy; p.phase += 0.008; }
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;
        if (p.y < -12) p.y = height + 12;
        if (p.y > height + 12) p.y = -12;
        const pulse = 0.78 + Math.sin(p.phase) * 0.22;
        context.beginPath();
        context.arc(p.x, p.y, p.radius * pulse, 0, Math.PI * 2);
        context.fillStyle = 'rgba(210,222,235,' + (p.alpha * pulse) + ')';
        context.fill();
        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const lineDistance = Math.hypot(p.x - q.x, p.y - q.y);
          if (lineDistance > 118) continue;
          context.beginPath();
          context.moveTo(p.x, p.y);
          context.lineTo(q.x, q.y);
          context.strokeStyle = 'rgba(195,211,228,' + ((1 - lineDistance / 118) * 0.045) + ')';
          context.lineWidth = 0.6;
          context.stroke();
        }
      }
    };
    const resize = () => {
      const rect = element.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      width = rect.width; height = rect.height;
      element.width = Math.round(width * dpr);
      element.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      createParticles(); draw();
    };
    const animate = (time: number) => {
      if (time - lastTime > 28) { draw(); lastTime = time; }
      if (!reducedMotion.matches && !document.hidden) frame = window.requestAnimationFrame(animate);
    };
    const onPointerMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      pointer.x = event.clientX - rect.left; pointer.y = event.clientY - rect.top;
    };
    const onPointerDown = () => { pointer.down = true; };
    const onPointerUp = () => { pointer.down = false; };
    const onVisibilityChange = () => {
      window.cancelAnimationFrame(frame);
      if (!document.hidden && !reducedMotion.matches) frame = window.requestAnimationFrame(animate);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    resize();
    if (!reducedMotion.matches) frame = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(frame); observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <div ref={node} aria-hidden="true" className="ambient-background fixed top-[calc(-1*var(--safe-top))] right-0 bottom-[calc(-1*var(--safe-bottom))] left-0 z-[-1] overflow-hidden">
      <canvas ref={leftCanvas} data-depth="0.2" className="absolute inset-0 h-full w-full" />
      <canvas ref={rightCanvas} data-depth="0.3" className="absolute inset-0 h-full w-full" />
      <canvas ref={particlesCanvas} data-depth="0.22" className="pointer-events-none absolute inset-0 h-full w-full" />
    </div>
  );
};
