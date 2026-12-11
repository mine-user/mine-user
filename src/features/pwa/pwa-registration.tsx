'use client';

import { SerwistProvider } from '@serwist/turbopack/react';
import { useEffect, type ReactNode } from 'react';

import { SITE_BASE_PATH, SITE_PWA } from '@/config/site';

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
    // 主站 / 本地（SITE_BASE_PATH 为空串）保持 SITE_PWA 原值。
    <SerwistProvider
      swUrl={SITE_BASE_PATH ? `${SITE_BASE_PATH}/sw.js` : SITE_PWA.swUrl}
      disable={!isProduction}
      cacheOnNavigation={SITE_PWA.cacheOnNavigation}
      reloadOnOnline={SITE_PWA.reloadOnOnline}
      options={{
        scope: SITE_BASE_PATH ? `${SITE_BASE_PATH}/` : SITE_PWA.scope,
        updateViaCache: SITE_PWA.updateViaCache,
      }}
    >
      {children}
    </SerwistProvider>
  );
}
