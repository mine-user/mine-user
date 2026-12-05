'use client';

import { useEffect, useState } from 'react';

import preloadSkipUrl from '@/scripts/preload-skip.js?url';

import { PAGE_RESTORE_EVENT, SITE_CONTENT_READY_EVENT } from '@/lib/app-events';
import { cn } from '@/lib/utils';

/** 加载圈至少停留的时间，避免秒开时只闪一下反而显得突兀 */
const MIN_VISIBLE_MS = 600;
/** 兜底时间：字体或图片异常时不至于一直卡在加载页 */
const MAX_WAIT_MS = 10_000;
/** 与样式中的淡出时长保持一致 */
const FADE_OUT_MS = 450;

type Phase = 'loading' | 'leaving' | 'done';

/** 首屏加载页：等待字体、首屏图片与虚拟形象就绪后淡出。 */
export const SitePreloader = () => {
  const [phase, setPhase] = useState<Phase>('loading');

  useEffect(() => {
    const startedAt = performance.now();
    const timers: number[] = [];
    let finished = false;

    const reveal = (immediate = false) => {
      if (finished) return;
      finished = true;

      // 从后台恢复时直接放行，不再等最小展示时间——此时资源早已就绪，
      // 继续等待只会让遮罩多盖一段时间，看起来像白屏。
      const remaining = immediate
        ? 0
        : Math.max(0, MIN_VISIBLE_MS - (performance.now() - startedAt));
      timers.push(
        window.setTimeout(() => {
          setPhase('leaving');
          timers.push(window.setTimeout(() => setPhase('done'), FADE_OUT_MS));
        }, remaining),
      );
    };

    // 只认协调器广播的统一恢复信号，不再各自判断 visibilitychange / pageshow 顺序。
    // 无论遮罩当前停在 loading 还是 leaving，恢复时都强制放行并收尾。
    const onRestore = () => {
      reveal(true);
      setPhase('done');
    };
    window.addEventListener(PAGE_RESTORE_EVENT, onRestore);

    // 不直接等 window load：它还会算上统计脚本、Service Worker 等与首屏无关的资源，
    // 慢网时会把加载页拖到兜底时间。字体、首屏图片与主体就绪后即可交还页面。
    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    let handleContentReady: (() => void) | undefined;
    const contentReady = document.querySelector('.home-stack')
      ? document.documentElement.dataset.siteContentReady === 'true'
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            handleContentReady = () => resolve();
            window.addEventListener(SITE_CONTENT_READY_EVENT, handleContentReady, { once: true });
          })
      : Promise.resolve();

    // 只等首屏会立即展示的图片；loading="lazy" 的交还给浏览器按需加载。
    const imagesReady = Promise.allSettled(
      Array.from(document.images)
        .filter((image) => image.loading !== 'lazy' && typeof image.decode === 'function')
        .map((image) => image.decode()),
    );

    const timedOut = new Promise<void>((resolve) => {
      timers.push(window.setTimeout(resolve, MAX_WAIT_MS));
    });

    void Promise.race([Promise.all([fontsReady, imagesReady, contentReady]), timedOut]).then(() =>
      reveal(),
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      if (handleContentReady) {
        window.removeEventListener(SITE_CONTENT_READY_EVENT, handleContentReady);
      }
      window.removeEventListener(PAGE_RESTORE_EVENT, onRestore);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <>
      <noscript>
        {/* 脚本不可用时没有机会淡出，直接让出页面 */}
        <style>{'#site-preloader{display:none}'}</style>
      </noscript>
      {/* 自动化环境直接隐藏遮罩；跳过规则已放在全局 CSS，避免组件卸载后失效 */}
      {/* eslint-disable-next-line @next/next/no-sync-scripts --
          必须同步：它给 <html> 打 preload-skip 标记，异步则遮罩会先闪一帧再隐藏 */}
      <script src={preloadSkipUrl} />
      {/* 纯 CSS 兜底：JS chunk 404 时 React 不会 hydrate，遮罩不能永远盖住 SSR 内容 */}
      <style>
        {'@keyframes site-preloader-failsafe{to{opacity:0;visibility:hidden}}#site-preloader{animation:site-preloader-failsafe 0s linear 12s forwards}'}
      </style>
      <div
        id="site-preloader"
        role="status"
        aria-live="polite"
        aria-label="页面加载中"
        style={{
          backgroundColor: 'var(--site-base)',
          // 与背景层同源：主屏的布局视口可能比物理屏幕矮一截（系统色带 / 工具栏），
          // 遮罩改用大视口高度铺满，避免淡出前与淡出瞬间底部露出系统底色。
          top: 'calc(-1 * var(--safe-top))',
          left: 'calc(-1 * var(--safe-left))',
          width: 'calc(100% + var(--safe-left) + var(--safe-right))',
          height: 'calc(100vh + var(--safe-top) + var(--safe-bottom))',
        }}
        className={cn(
          'fixed z-[1000] transition-opacity duration-[450ms] ease-out',
          phase === 'leaving' && 'pointer-events-none opacity-0',
        )}
      >
        {/* 加载圈是功能性的进度反馈，不随 reduced-motion 停转；冻结的圈会让人以为卡住了。
            定位层只负责居中、svg 只负责自转，两个 transform 分开，rotate 才不会覆盖 translate。
            top 取 --preload-center（iOS 主屏下由 app-height.js 在首帧用屏幕高度锁死）而不是 50%：
            冷启动时视口高度会连续变化，按容器百分比居中会让圈跟着上下跳；
            safe-top 的补偿是抵消遮罩向上扩出去的那一段，使圈仍落在屏幕中线。 */}
        <div
          aria-hidden="true"
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ top: 'calc(var(--preload-center, 50%) + var(--safe-top))' }}
        >
          <svg
            // iOS 上细线 SVG 逐帧重绘会发颤，提到合成层后整块旋转
            style={{ willChange: 'transform', backfaceVisibility: 'hidden' }}
            className="size-12 animate-spin"
            viewBox="0 0 50 50"
            aria-hidden="true"
          >
            <circle cx="25" cy="25" r="20" fill="none" strokeWidth="2.5" className="stroke-white/10" />
            <circle
              cx="25"
              cy="25"
              r="20"
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="30 96"
              className="stroke-brand"
            />
          </svg>
        </div>
        <span className="sr-only">正在加载</span>
      </div>
    </>
  );
};
