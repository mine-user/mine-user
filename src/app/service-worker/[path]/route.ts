import { randomUUID } from 'node:crypto';

import { createSerwistRoute } from '@serwist/turbopack';

import { SITE_PWA } from '@/config/site';

// CI 可用 BUILD_ID（提交号）作为离线页版本；本地构建用随机值保证每次构建都是新修订。
const revision = process.env.BUILD_ID ?? randomUUID();

// —— 部署常量注入（esbuild define，见 sw.ts 顶部的 declare）——
// SW 由 esbuild 单独编译、读不到 process.env，须在编译期写进产物：
// CI 注入 NEXT_PUBLIC_BASE_PATH=''（自定义域名无前缀，basePath 为空串）；
// 未注入时仅静态导出（NEXT_STATIC_EXPORT=1）才按 GITHUB_REPOSITORY 推导。
const isStaticExport = process.env.NEXT_STATIC_EXPORT === '1';
const basePath =
  process.env.NEXT_PUBLIC_BASE_PATH ??
  (isStaticExport && process.env.GITHUB_REPOSITORY
    ? `/${process.env.GITHUB_REPOSITORY.split('/')[1]!}`
    : '');

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    swSrc: SITE_PWA.swSrc,
    // 图标、启动图、字体与 Live2D 模型都随源码进入 _next/static（带内容哈希），
    // Serwist 默认扩展名不含 .png / .woff2 / .moc3，需显式纳入离线预缓存。
    globPatterns: [
      '.next/static/**/*.{js,css,html,ico,apng,png,avif,jpg,jpeg,jfif,pjpeg,pjp,gif,svg,webp,woff,woff2,json,webmanifest,moc3}',
    ],
    // 离线兜底页为手动条目，不走 modifyURLPrefix / manifestTransforms：
    // Pages 版带 trailingSlash，子路径下需补尾斜杠与产物路径一致。
    additionalPrecacheEntries: [
      {
        url: basePath === '' ? SITE_PWA.offlineUrl : `${basePath}${SITE_PWA.offlineUrl}/`,
        revision,
      },
    ],
    // Windows 上显式使用原生 esbuild，避免回退到 wasm 带来的体积与速度损耗。
    useNativeEsbuild: true,
    esbuildOptions: {
      define: {
        __BASE_PATH__: JSON.stringify(basePath),
      },
    },
  });
