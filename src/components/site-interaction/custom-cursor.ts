const lerp = (a: number, b: number, n: number) => (1 - n) * a + n * b;

export function initCustomCursor() {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  if (isCoarsePointer) return () => {};

  if (document.getElementById('custom-cursor-dot')) return () => {};

  const styleEl = document.createElement('style');
  styleEl.id = 'custom-cursor-style';
  styleEl.textContent = `
    #custom-cursor-dot {
      position: fixed;
      top: 0;
      left: 0;
      width: 36px;
      height: 36px;
      background: #ffffff;
      border-radius: 50%;
      opacity: 0.35;
      box-shadow: 0 0 12px 2px rgba(255, 255, 255, 0.45), 0 0 24px 6px rgba(255, 255, 255, 0.2);
      z-index: 10086;
      pointer-events: none;
      transform: translate3d(0, 0, 0) scale(1);
      transition: 0.2s ease-in-out;
      transition-property: opacity, transform, box-shadow;
      will-change: transform;
    }

    #custom-cursor-dot.hidden {
      opacity: 0;
      transform: translate3d(0, 0, 0) scale(1);
    }

    #custom-cursor-dot.hover {
      opacity: 0.2;
      transform: translate3d(0, 0, 0) scale(2.2);
      box-shadow: 0 0 18px 4px rgba(255, 255, 255, 0.5), 0 0 36px 10px rgba(255, 255, 255, 0.25);
    }

    #custom-cursor-dot.active {
      opacity: 0.65;
      transform: translate3d(0, 0, 0) scale(0.6);
      box-shadow: 0 0 8px 2px rgba(255, 255, 255, 0.7);
    }

    *, *::before, *::after {
      cursor: none !important;
    }
  `;
  document.head.appendChild(styleEl);

  const cursor = document.createElement('div');
  cursor.id = 'custom-cursor-dot';
  cursor.classList.add('hidden');
  document.body.appendChild(cursor);

  const pos: {
    curr: { x: number; y: number } | null;
    prev: { x: number; y: number } | null;
  } = { curr: null, prev: null };

  let rafId: number | undefined;
  let paused = document.visibilityState === 'hidden';
  
  // ✅ 1:1 绝对跟手 / 零延迟：将系数设为 1，消除所有插值延迟
  const followRatio = 1;

  const move = (left: number, top: number) => {
    cursor.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  };

  const isPointerElement = (target: EventTarget | null): boolean => {
    let el = target as HTMLElement | null;
    while (el && el !== document.body) {
      const tag = el.tagName.toLowerCase();
      if (
        tag === 'a' ||
        tag === 'button' ||
        el.getAttribute('role') === 'button' ||
        el.hasAttribute('onclick') ||
        el.classList.contains('cursor-pointer')
      ) {
        return true;
      }
      el = el.parentElement;
    }
    return false;
  };

  const handleMouseOver = (e: MouseEvent) => {
    if (isPointerElement(e.target)) {
      cursor.classList.add('hover');
    } else {
      cursor.classList.remove('hover');
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    const next = { x: e.clientX - 18, y: e.clientY - 18 };
    if (pos.curr === null) {
      move(next.x, next.y);
      pos.prev = { ...next };
    }
    pos.curr = next;
    cursor.classList.remove('hidden');
    scheduleRender();
  };

  const handleMouseEnter = () => {
    cursor.classList.remove('hidden');
    scheduleRender();
  };
  const handleMouseLeave = () => {
    cursor.classList.add('hidden');
    stopRender();
  };
  const handleMouseDown = () => cursor.classList.add('active');
  const handleMouseUp = () => cursor.classList.remove('active');

  const handleVisibility = () => {
    paused = document.visibilityState === 'hidden';
    if (paused) {
      stopRender();
    } else {
      scheduleRender();
    }
  };

  document.addEventListener('mouseover', handleMouseOver, true);
  document.addEventListener('mousemove', handleMouseMove, { passive: true });
  document.addEventListener('mouseenter', handleMouseEnter);
  document.addEventListener('mouseleave', handleMouseLeave);
  document.addEventListener('mousedown', handleMouseDown);
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('visibilitychange', handleVisibility);

  const stopRender = () => {
    if (rafId !== undefined) cancelAnimationFrame(rafId);
    rafId = undefined;
  };

  const scheduleRender = () => {
    if (paused || !pos.curr || rafId !== undefined) return;
    rafId = requestAnimationFrame(render);
  };

  const render = () => {
    rafId = undefined;
    if (paused || !pos.curr) return;

    if (!pos.prev) pos.prev = { ...pos.curr };
    
    // 当 followRatio 为 1 时，lerp 计算结果直接等于 pos.curr.x，实现无延迟
    pos.prev.x = lerp(pos.prev.x, pos.curr.x, followRatio);
    pos.prev.y = lerp(pos.prev.y, pos.curr.y, followRatio);
    move(pos.prev.x, pos.prev.y);

    // 即使跟手了，保留此判断以确保动画循环正常结束
    const remainingX = pos.curr.x - pos.prev.x;
    const remainingY = pos.curr.y - pos.prev.y;
    if (Math.abs(remainingX) > 0.05 || Math.abs(remainingY) > 0.05) {
      scheduleRender();
    } else {
      pos.prev = { ...pos.curr };
      move(pos.prev.x, pos.prev.y);
    }
  };

  // 销毁
  return () => {
    stopRender();
    document.removeEventListener('mouseover', handleMouseOver, true);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseenter', handleMouseEnter);
    document.removeEventListener('mouseleave', handleMouseLeave);
    document.removeEventListener('mousedown', handleMouseDown);
    document.removeEventListener('mouseup', handleMouseUp);
    document.removeEventListener('visibilitychange', handleVisibility);
    cursor.remove();
    styleEl.remove();
  };