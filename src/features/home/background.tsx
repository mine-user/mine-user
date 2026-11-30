'use client';

import React, { useEffect, useRef } from 'react';
import type { BasicsProps } from '@/components/ui/types';
import backgroundLeftImage from '@/assets/background-left.webp';
import backgroundRightImage from '@/assets/background-right.webp';

type IDetroitBackgroundProps = BasicsProps;

type Particle = {
  x: number; y: number; vx: number; vy: number;
  radius: number; phase: number; alpha: number;
};

export const DetroitBackground: React.FC<IDetroitBackgroundProps> = () => {
  const node = useRef<HTMLDivElement>(null);
  const leftCanvas = useRef<HTMLCanvasElement>(null);
  const rightCanvas = useRef<HTMLCanvasElement>(null);
  const particlesCanvas = useRef<HTMLCanvasElement>(null);

  // Keep the original two artwork files, but rasterize them into Canvas layers.
  // Their positions, scale and blur match the previous Next/Image composition.
  useEffect(() => {
    const leftElement = leftCanvas.current;
    const rightElement = rightCanvas.current;
    const leftContext = leftElement?.getContext('2d');
    const rightContext = rightElement?.getContext('2d');
    if (!leftElement || !rightElement || !leftContext || !rightContext) return;

    const leftImage = new window.Image();
    const rightImage = new window.Image();
    leftImage.src = backgroundLeftImage.src;
    rightImage.src = backgroundRightImage.src;

    const render = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (const canvas of [leftElement, rightElement]) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
      }

      leftContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      rightContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      leftContext.clearRect(0, 0, width, height);
      rightContext.clearRect(0, 0, width, height);

      const mobile = window.matchMedia('(max-width: 640px)').matches;
      const leftX = mobile ? -40 : -80;
      const leftY = -32;
      const leftW = width * 0.35;
      const leftH = height + 64;
      const rightX = width * (mobile ? 0.2 : 0.26);
      const rightY = -32;
      const rightW = width * 0.8;
      const rightH = height + 80;

      if (leftImage.complete && leftImage.naturalWidth > 0) {
        leftContext.save();
        leftContext.filter = 'blur(8px)';
        const tint = leftContext.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(249,250,251,0.20)');
        tint.addColorStop(1, 'rgba(229,231,235,0.20)');
        leftContext.fillStyle = tint;
        leftContext.fillRect(leftX, leftY, leftW, leftH);
        leftContext.drawImage(leftImage, leftX, leftY, leftW, leftH);
        leftContext.restore();
      }

      if (rightImage.complete && rightImage.naturalWidth > 0) {
        rightContext.save();
        rightContext.filter = 'blur(8px)';
        const tint = rightContext.createLinearGradient(0, 0, 0, height);
        tint.addColorStop(0, 'rgba(249,250,251,0.20)');
        tint.addColorStop(1, 'rgba(229,231,235,0.20)');
        rightContext.fillStyle = tint;
        rightContext.fillRect(rightX, rightY, rightW, rightH);
        rightContext.drawImage(rightImage, rightX, rightY, rightW, rightH);
        rightContext.restore();
      }
    };

    leftImage.onload = render;
    rightImage.onload = render;
    const observer = new ResizeObserver(render);
    observer.observe(document.documentElement);
    render();

    return () => {
      observer.disconnect();
      leftImage.onload = null;
      rightImage.onload = null;
    };
  }, []);

  // Retain the same layered mouse parallax interaction as the original page.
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

  // Fine particles and connecting lines remain an additional, subtle Canvas layer.
  useEffect(() => {
    const element = particlesCanvas.current;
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
        radius: Math.random() * 1.1 + 0.3,
        phase: Math.random() * Math.PI * 2,
        alpha: Math.random() * 0.18 + 0.06,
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
      for (let i = 0; i < particles.length; i += 1) {
        const particle = particles[i];
        const dx = particle.x - pointer.x;
        const dy = particle.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 190) {
          const force = ((190 - distance) / 190) * 0.012 * (pointer.down ? 1 : 0.4);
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
        context.fillStyle = `rgba(210, 222, 235, ${particle.alpha * pulse})`;
        context.fill();

        for (let j = i + 1; j < particles.length; j += 1) {
          const other = particles[j];
          const lineDistance = Math.hypot(particle.x - other.x, particle.y - other.y);
          if (lineDistance > 118) continue;
          context.beginPath();
          context.moveTo(particle.x, particle.y);
          context.lineTo(other.x, other.y);
          context.strokeStyle = `rgba(195, 211, 228, ${(1 - lineDistance / 118) * 0.045})`;
          context.lineWidth = 0.6;
          context.stroke();
        }
      }
    };

    const animate = (time: number) => {
      if (time - lastTime > 28) {
        draw(time);
        lastTime = time;
      }
      if (!reducedMotion.matches && !document.hidden) frame = window.requestAnimationFrame(animate);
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
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <div
      ref={node}
      aria-hidden="true"
      className="ambient-background fixed top-[calc(-1*var(--safe-top))] right-0 bottom-[calc(-1*var(--safe-bottom))] left-0 z-[-1] overflow-hidden"
    >
      <canvas
        ref={leftCanvas}
        data-depth="0.2"
        className="absolute inset-0 h-full w-full blur-[8px]"
      />
      <canvas
        ref={rightCanvas}
        data-depth="0.3"
        className="absolute inset-0 h-full w-full blur-[8px]"
      />
      <canvas
        ref={particlesCanvas}
        data-depth="0.22"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    </div>
  );
};
