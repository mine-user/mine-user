import { type FC, useEffect, useRef } from 'react';

import type { BasicsProps } from '@/components/ui/types';

type IDetroitBackgroundProps = BasicsProps;

export const DetroitBackground: FC<IDetroitBackgroundProps> = () => {
  const node = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = node.current;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (!element || !finePointer.matches) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let frame = 0;
    let lastClientX = window.innerWidth / 2;
    let lastClientY = window.innerHeight / 2;

    const render = () => {
      currentX += (targetX - currentX) * 0.09;
      currentY += (targetY - currentY) * 0.09;
      element.style.setProperty('--pointer-x', currentX.toFixed(4));
      element.style.setProperty('--pointer-y', currentY.toFixed(4));

      if (Math.abs(targetX - currentX) > 0.0005 || Math.abs(targetY - currentY) > 0.0005) {
        frame = window.requestAnimationFrame(render);
      } else {
        frame = 0;
      }
    };

    const updateTarget = (clientX: number, clientY: number) => {
      if (!window.innerWidth || !window.innerHeight) return;
      targetX = clientX / window.innerWidth - 0.5;
      targetY = clientY / window.innerHeight - 0.5;
      if (!frame) frame = window.requestAnimationFrame(render);
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
      lastClientX = event.clientX;
      lastClientY = event.clientY;
      updateTarget(lastClientX, lastClientY);
    };

    const handleResize = () => updateTarget(lastClientX, lastClientY);

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });
    window.visualViewport?.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={node} className="detroit-background" aria-hidden="true">
      <div className="detroit-background__haze" />
      <div className="detroit-background__scene detroit-background__scene--left">
        <div className="detroit-background__building detroit-background__building--left-back" />
        <div className="detroit-background__building detroit-background__building--left-front" />
        <div className="detroit-background__lights detroit-background__lights--left" />
      </div>
      <div className="detroit-background__scene detroit-background__scene--right">
        <div className="detroit-background__building detroit-background__building--right" />
        <div className="detroit-background__lights detroit-background__lights--right" />
        <div className="detroit-background__screen" />
      </div>
      <svg
        className="detroit-background__linework"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="detroit-line-warm" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff9a62" stopOpacity="0.1" />
            <stop offset="0.45" stopColor="#ff7048" stopOpacity="0.75" />
            <stop offset="1" stopColor="#ff4f3a" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="detroit-line-cool" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8cc8ff" stopOpacity="0.1" />
            <stop offset="0.5" stopColor="#5b9fdc" stopOpacity="0.7" />
            <stop offset="1" stopColor="#2b5e93" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <g className="detroit-background__linework-city" stroke="url(#detroit-line-warm)" strokeWidth="1.4">
          <path d="M-40 780V218l146-72 184 58 138-42 126 42v576" />
          <path d="M106 146v634M290 204v576M468 162v618M-40 316h498M-40 414h498M-40 512h498M-40 610h498" />
          <path d="M20 218h58v58H20zM156 146h70v74h-70zM332 236h64v58h-64zM210 342h54v52h-54zM382 342h58v52h-58zM64 440h70v52H64zM224 440h54v52h-54zM386 440h52v52h-52zM18 538h58v52H18zM156 538h70v52h-70zM332 538h64v52h-64zM210 636h54v52h-54zM382 636h58v52h-58z" />
          <path d="M-8 774h526M12 206l94-48 92 30M314 190l82-24 64 22" opacity="0.55" />
        </g>
        <g className="detroit-background__linework-screen" stroke="url(#detroit-line-cool)" strokeWidth="1.4">
          <path d="M866 202l366-38 72 310-366 44z" />
          <path d="M889 224l319-33 58 262-319 37z" />
          <path d="M1081 518l-5 112M995 646l171-17M927 260l44-5M927 282l86-9M927 304l62-7" />
          <path d="M806 676l344-42 112 66-350 46zM834 698l278-34 70 40-280 36z" />
          <path d="M902 706l34-4M954 701l34-4M1006 696l34-4M1058 691l34-4M1110 686l34-4" opacity="0.55" />
        </g>
        <g stroke="url(#detroit-line-cool)" strokeWidth="1" opacity="0.35">
          <circle cx="1250" cy="142" r="5" />
          <circle cx="1274" cy="142" r="5" />
          <circle cx="1298" cy="142" r="5" />
          <path d="M1218 124h112M1218 160h112" />
        </g>
      </svg>
      <div className="detroit-background__vignette" />
    </div>
  );
};
