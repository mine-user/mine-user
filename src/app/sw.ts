/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { defaultCache } from '@serwist/turbopack/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { Serwist } from 'serwist';

// SW 由 esbuild 单独编译，不能用 tsconfig 路径别名，使用相对路径引入配置。
import { SITE_PWA } from '../config/site/pwa';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// —— 构建期注入的部署常量（由 service-worker/[path]/route.ts 的 esbuild define 提供）——
// SW 由 esbuild 单独编译，process.env 不会注入，须以 define 写进产物：
// 主站（Vercel）构建为空串；GitHub Pages 版为 /<repo>。
declare const __BASE_PATH__: string;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: SITE_PWA.skipWaiting,
  clientsClaim: SITE_PWA.clientsClaim,
  navigationPreload: SITE_PWA.navigationPreload,
  runtimeCaching: [
    // QQ 音乐音频必须直连网络：defaultCache 末尾的「所有跨域请求」规则会用
    // NetworkFirst 缓存，206/Range 语义下缓存播放地址会得到损坏的音频。
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        // Pages（静态导出）启用 trailingSlash：子路径下离线页需补尾斜杠才与产物一致；
        // 主站 basePath 为空串时保持原值。
        url:
          __BASE_PATH__ === ''
            ? SITE_PWA.offlineUrl
            : `${__BASE_PATH__}${SITE_PWA.offlineUrl}/`,
        matcher({ request }) {
          return request.destination === 'document';
        },
      },
    ],
  },
});

serwist.addEventListeners();
