import { randomUUID } from 'node:crypto';

import { createSerwistRoute } from '@serwist/turbopack';

import { SITE_PWA } from '@/config/site';

// CI 可用 BUILD_ID（提交号）作为离线页版本；本地构建用随机值保证每次构建都是新修订。
const revision = process.env.BUILD_ID ?? randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    swSrc: SITE_PWA.swSrc,
    // 图标、启动图、字体与 Live2D 模型都随源码进入 _next/static（带内容哈希），
    // Serwist 默认扩展名不含 .png / .woff2 / .moc3，需显式纳入离线预缓存。
    globPatterns: [
      '.next/static/**/*.{js,css,html,ico,apng,png,avif,jpg,jpeg,jfif,pjpeg,pjp,gif,svg,webp,woff,woff2,json,webmanifest,moc3}',
    ],
    additionalPrecacheEntries: [{ url: SITE_PWA.offlineUrl, revision }],
    // Windows 上显式使用原生 esbuild，避免回退到 wasm 带来的体积与速度损耗。
    useNativeEsbuild: true,
  });
