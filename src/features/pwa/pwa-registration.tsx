
'use client';

import { SerwistProvider } from '@serwist/turbopack/react';
import { useEffect, type ReactNode } from 'react';

import { IS_PAGES_DEPLOY, SITE_BASE_PATH, SITE_PWA } from '@/config/site';

/**
 * 部署形态对应的 SW 脚本地址：
 * - GitHub Pages 静态导出（IS_PAGES_DEPLOY）：注册站点根的副本
 *   （out/sw.js，由 CI 从 out/service-worker/sw.js 复制）。Serwist route
 *   产物位于 /service-worker/，静态托管会剥离其 Service-Worker-Allowed: /
 *   响应头，浏览器据此把该脚本的最大作用域限制为 /service-worker/，注册
 *   scope '/' 必然被拒（SecurityError）。副本位于站点根，作用域不受限。
 *   信号用 IS_PAGES_DEPLOY（NEXT_PUBLIC_SITE_DEPLOY 内联，客户端/服务端
 *   同值）：NEXT_STATIC_EXPORT 不会内联进客户端 bundle，客户端侧不可用。
 * - 主站 / 本地（Vercel，可自定义响应头）：保持 Serwist route 的
 *   SITE_PWA.swUrl，由 next.config headers() 下发 Service-Worker-Allowed。
 */
const swScriptUrl = IS_PAGES_DEPLOY
  ? `${SITE_BASE_PATH}${SITE_PWA.staticExportSwUrl}`
  : SITE_PWA.swUrl;
const swScope = IS_PAGES_DEPLOY ? `${SITE_BASE_PATH}/` : SITE_PWA.scope;

/**
 * 迁移清理：旧版本把 SW 注册在 /sw.js，上一版在 /serwist/sw.js，旧地址不再提供脚本后
 * 浏览器仍会尝试更新它并报 404。新 SW 注册前先注销这些旧 registration，
 * 并删除旧的手写缓存，避免继续请求不存在的脚本。
 */
async function cleanupLegacyServiceWorker() {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((registration) =>
            [registration.installing, registration.waiting, registration.active].some((worker) => {
              if (!worker) return false;
              try {
                // legacySwPaths 是 as const 元组，includes 的参数会被窄化成字面量联合，这里用 some 比较
                const { pathname } = new URL(worker.scriptURL);
                return SITE_PWA.legacySwPaths.some((legacy) => legacy === pathname);
              } catch {
                return false;
              }
            }),
          )
          .map((registration) => registration.unregister()),
      );
    } catch {
      // 清理失败不应阻塞新 SW 注册
    }
  }

  if (typeof caches === 'undefined') return;
  try {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(SITE_PWA.legacyCachePrefix))
        .map((name) => caches.delete(name)),
    );
  } catch {
    // 隐私模式下 Cache Storage 可能不可用，忽略即可
  }
}

export function PwaRegistration({ children }: { children: ReactNode }) {
  const isProduction = process.env.NODE_ENV === 'production';

  useEffect(() => {
    if (!isProduction) return;
    void cleanupLegacyServiceWorker();
  }, [isProduction]);

  return (
    // GitHub Pages 版：SW 副本放在站点根（out/sw.js，由 CI 复制），scope 即最大合法
    // scope —— 静态托管无法下发 Service-Worker-Allowed，SW 必须位于作用域根目录。
    // 主站 / 本地（IS_PAGES_DEPLOY 为 false）保持 SITE_PWA 原值。
    <SerwistProvider
      swUrl={swScriptUrl}
      disable={!isProduction}
      cacheOnNavigation={SITE_PWA.cacheOnNavigation}
      reloadOnOnline={SITE_PWA.reloadOnOnline}
      options={{
        scope: swScope,
        updateViaCache: SITE_PWA.updateViaCache,
      }}
    >
      {children}
    </SerwistProvider>
  );
}
