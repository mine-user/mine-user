'use client';

import React, { useEffect, useRef } from 'react';

import type { BasicsProps } from '@/components/ui/types';

type IDetroitBackgroundProps = BasicsProps;

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  alpha: number;
};

export const DetroitBackground: React.FC<IDetroitBackgroundProps> = () => {
  const node = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let parallax: { destroy: () => void } | undefined;

    void import('parallax-js').then(({ default: Parallax }) => {
      if (cancelled || !node.current) return;
      parallax = new Parallax(node.current);
    });

    return () => {
      cancelled = true;
      parallax?.destroy();
    };
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d', { alpha: true });
    if (!element || !context) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: -1000, y: -1000, down: false };
    let width = 0;
    let height = 0;
    let frame = 0;
    let lastTime = 0;
    let particles: Particle[] = [];

    const createParticles = () => {
      const count = Math.max(42, Math.min(128, Math.round((width * height) / 15500)));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12,
        radius: Math.random() * 1.25 + 0.35,
        phase: Math.random() * Math.PI * 2,
        alpha: Math.random() * 0.32 + 0.12,
      }));
    };

    const resize = () => {
      const rect = element.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      width = rect.width;
      height = rect.height;
      element.width = Math.round(width * dpr);
      element.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      createParticles();
      draw(0);
    };

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height);

      const drift = time * 0.00012;
      const pointerStrength = pointer.down ? 1 : 0.45;

      // 细而克制的流光弧线，为深色背景增加空间层次。
      for (let index = 0; index < 3; index += 1) {
        const y = height * (0.28 + index * 0.23);
        const offset = Math.sin(drift + index * 1.8) * height * 0.055;
        const gradient = context.createLinearGradient(0, y - 100, width, y + 100);
        gradient.addColorStop(0, 'rgba(190, 210, 224, 0)');
        gradient.addColorStop(0.48, 'rgba(190, 210, 224, 0.13)');
        gradient.addColorStop(1, 'rgba(160, 174, 196, 0)');
        context.beginPath();
        context.moveTo(-40, y + offset);
        context.bezierCurveTo(
          width * 0.28,
          y - height * 0.16 + offset,
          width * 0.64,
          y + height * 0.16 - offset,
          width + 40,
          y - offset,
        );
        context.strokeStyle = gradient;
        context.lineWidth = index === 1 ? 1.15 : 0.7;
        context.stroke();
      }

      for (let i = 0; i < particles.length; i += 1) {
        const particle = particles[i];
        const dx = particle.x - pointer.x;
        const dy = particle.y - pointer.y;
        const distance = Math.hypot(dx, dy);

        if (distance < 190) {
          const force = ((190 - distance) / 190) * 0.018 * pointerStrength;
          particle.x += (dx / (distance || 1)) * force * 18;
          particle.y += (dy / (distance || 1)) * force * 18;
        }

        if (!reducedMotion.matches) {
          particle.x += particle.vx;
          particle.y += particle.vy;
          particle.phase += 0.008;
        }

        if (particle.x < -12) particle.x = width + 12;
        if (particle.x > width + 12) particle.x = -12;
        if (particle.y < -12) particle.y = height + 12;
        if (particle.y > height + 12) particle.y = -12;

        const pulse = 0.78 + Math.sin(particle.phase) * 0.22;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius * pulse, 0, Math.PI * 2);
        context.fillStyle = `rgba(205, 220, 234, ${particle.alpha * pulse})`;
        context.fill();

        for (let j = i + 1; j < particles.length; j += 1) {
          const other = particles[j];
          const lineDistance = Math.hypot(particle.x - other.x, particle.y - other.y);
          if (lineDistance > 118) continue;
          const opacity = (1 - lineDistance / 118) * 0.105;
          context.beginPath();
          context.moveTo(particle.x, particle.y);
          context.lineTo(other.x, other.y);
          context.strokeStyle = `rgba(185, 205, 224, ${opacity * 1.35})`;
          context.lineWidth = 0.65;
          context.stroke();
        }
      }
    };

    const animate = (time: number) => {
      if (time - lastTime > 28) {
        draw(time);
        lastTime = time;
      }
      if (!reducedMotion.matches && !document.hidden) {
        frame = window.requestAnimationFrame(animate);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
    };
    const onPointerDown = () => { pointer.down = true; };
    const onPointerUp = () => { pointer.down = false; };
    const onVisibilityChange = () => {
      window.cancelAnimationFrame(frame);
      if (document.hidden) return;
      if (reducedMotion.matches) draw(0);
      else frame = window.requestAnimationFrame(animate);
    };
    const onMotionChange = () => {
      window.cancelAnimationFrame(frame);
      if (reducedMotion.matches) draw(0);
      else frame = window.requestAnimationFrame(animate);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(element);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionChange);

    resize();
    if (!reducedMotion.matches) frame = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionChange);
    };
  }, []);

  return (
    <div
      ref={node}
      aria-hidden="true"
      className="ambient-background fixed top-[calc(-1*var(--safe-top))] right-0 bottom-[calc(-1*var(--safe-bottom))] left-0 z-[-1] overflow-hidden"
    >
      <style>{`
        html {
          background-color: #1d1e20 !important;
          background-image:
            radial-gradient(23rem 23rem at 70% 30%, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0)),
            linear-gradient(180deg, #30343b 0%, #22252b 20rem, #1b1d22 42rem, #15161a 62rem) !important;
          background-blend-mode: overlay, normal;
          background-repeat: no-repeat;
          background-attachment: fixed;
        }
        .ambient-background {
          background: #1d1e20;
          background-image:
            radial-gradient(ellipse 34rem 29rem at 70% 27%, rgba(255, 255, 255, 0.19), transparent 78%),
            radial-gradient(ellipse 42rem 38rem at 12% 42%, rgba(190, 205, 220, 0.11), transparent 76%),
            radial-gradient(ellipse 48rem 38rem at 92% 72%, rgba(125, 145, 172, 0.12), transparent 78%),
            linear-gradient(180deg, #30343b 0%, #22252b 20rem, #1b1d22 42rem, #15161a 62rem);
        }
        .ambient-background-base {
          background:
            radial-gradient(ellipse 44% 46% at 20% 36%, rgba(220, 230, 240, 0.14), transparent 74%),
            radial-gradient(ellipse 48% 54% at 78% 34%, rgba(255, 255, 255, 0.13), transparent 76%),
            radial-gradient(ellipse 38% 40% at 56% 84%, rgba(105, 126, 153, 0.12), transparent 76%),
            linear-gradient(150deg, #30343b 0%, #22252b 48%, #17191e 100%);
        }
        .ambient-background-glow-cyan {
          background:
            radial-gradient(ellipse 42% 38% at 24% 34%, rgba(190, 218, 229, 0.13), transparent 76%),
            radial-gradient(ellipse 34% 42% at 72% 22%, rgba(175, 198, 218, 0.11), transparent 78%);
          filter: blur(46px);
        }
        .ambient-background-glow-violet {
          background:
            radial-gradient(ellipse 40% 46% at 78% 72%, rgba(148, 158, 184, 0.13), transparent 78%),
            radial-gradient(ellipse 28% 34% at 42% 86%, rgba(118, 147, 169, 0.1), transparent 78%);
          filter: blur(54px);
        }
        .ambient-background-grid {
          opacity: 0.12;
          background-image:
            linear-gradient(rgba(220, 230, 240, 0.045) 1px, transparent 1px),
            linear-gradient(90deg, rgba(220, 230, 240, 0.045) 1px, transparent 1px);
          mask-image: radial-gradient(ellipse at 50% 48%, #000 8%, transparent 76%);
        }
        .ambient-background-canvas {
          opacity: 0.92;
          mask-image: radial-gradient(ellipse at 50% 50%, #000 18%, rgba(0, 0, 0, 0.82) 68%, transparent 100%);
        }
        @media (width < 40rem) {
          .ambient-background-grid { opacity: 0.08; }
          .ambient-background-canvas { opacity: 0.72; }
        }
      `}</style>
      <div className="ambient-background-base absolute inset-[-5%]" data-depth="0.08" />
      <div className="ambient-background-glow ambient-background-glow-cyan absolute inset-[-8%]" data-depth="0.18" />
      <div className="ambient-background-glow ambient-background-glow-violet absolute inset-[-8%]" data-depth="0.28" />
      <div className="ambient-background-grid absolute inset-[-4%]" data-depth="0.12" />
      <canvas ref={canvas} className="ambient-background-canvas absolute inset-0 h-full w-full" data-depth="0.2" />
    </div>
  );
};
