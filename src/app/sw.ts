/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { defaultCache } from '@serwist/turbopack/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { NetworkOnly, Serwist } from 'serwist';

// SW 由 esbuild 单独编译，不能用 tsconfig 路径别名，使用相对路径引入配置。
import { SITE_PWA } from '../config/site/pwa';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: SITE_PWA.skipWaiting,
  clientsClaim: SITE_PWA.clientsClaim,
  navigationPreload: SITE_PWA.navigationPreload,
  runtimeCaching: [
    // QQ 音乐音频必须直连网络：defaultCache 末尾的「所有跨域请求」规则会用 NetworkFirst
    // 并尝试写入 Cache API，而 Cache API 无法缓存 206 Partial Content，SW 转发还可能丢失
    // Range 头，导致 <audio> 报 MEDIA_ERR_SRC_NOT_SUPPORTED（code 4）。媒体流不进 SW 缓存。
    {
      matcher: ({ url, sameOrigin, request }) =>
        !sameOrigin &&
        (request.destination === 'audio' ||
          url.hostname.endsWith('.qqmusic.qq.com') ||
          url.hostname.endsWith('.tc.qq.com')),
      handler: new NetworkOnly(),
    },
    // 支付、留言与状态接口必须实时：放在 defaultCache 之前，避免落入通用 NetworkFirst 缓存。
    {
      matcher: ({ sameOrigin, url: { pathname } }) =>
        sameOrigin && pathname.startsWith(SITE_PWA.apiPrefix),
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: SITE_PWA.offlineUrl,
        matcher({ request }) {
          return request.destination === 'document';
        },
      },
    ],
  },
});

serwist.addEventListeners();
