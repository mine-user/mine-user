import { randomBytes } from 'node:crypto';
import { withSerwist } from '@serwist/turbopack';
import type { NextConfig } from 'next';

import { SITE_CDN_CACHE } from './src/config/site/cdn';
import { SITE_PWA } from './src/config/site/pwa';

// Next 16 默认拦截跨域 dev 请求；预览沙箱的代理域名通过 .env.local 注入，
// 避免把环境专属主机名写进仓库。
const allowedDevOrigins = (process.env.NEXT_ALLOWED_DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// —— GitHub Pages 静态导出开关 ——
// 仅在 CI（NEXT_STATIC_EXPORT=1，见 .github/workflows/main.yml）时启用 output: 'export'：
// GitHub Pages 只能托管静态文件，需要把站点导出为纯 HTML/静态资源。
// Vercel / 本地 dev 与 build 不受影响（开关默认关闭）。
// basePath 取 GITHUB_REPOSITORY 的仓库名段（owner/repo → /repo），
// 对应 Pages 项目站点 URL https://owner.github.io/repo/；可用 NEXT_PUBLIC_BASE_PATH 显式覆盖。
const IS_STATIC_EXPORT = process.env.NEXT_STATIC_EXPORT === '1';
const githubPagesBasePath = process.env.NEXT_PUBLIC_BASE_PATH
  ?? (process.env.GITHUB_REPOSITORY
    ? `/${process.env.GITHUB_REPOSITORY.split('/')[1]!}`
    : '');

/** 静态导出专用配置：export 模式 + trailingSlash（Pages 无服务端路由重写，/about/ 需落到 about/index.html） */
const staticExportConfig: Partial<NextConfig> = IS_STATIC_EXPORT
  ? {
      output: 'export',
      trailingSlash: true,
      basePath: githubPagesBasePath || undefined,
    }
  : {};

/** Service Worker 必须永不缓存，否则新版本推不下去 */
const SW_CACHE = SITE_CDN_CACHE.serviceWorker;
/**
 * CSP 跨域白名单统一来自 SITE_PWA.csp（见 src/config/site/pwa.ts），
 * 这里只负责按页面 / SW 两种作用域组装成最终头字符串。
 *
 * SW 自身的 CSP：Serwist 会在 worker 内部 fetch 跨域资源（统计脚本、音乐 CDN），
 * 只写 default-src 'self' 会让这些请求被 connect-src 回退规则拦掉，
 * 因此 SW 的 connect-src 需要额外放行 connectSwOnly（音乐 CDN 由 worker 直连，
 * 页面只请求同源 /api，故不进入页面 CSP）。
 */
const SW_CONNECT_SRC = [...SITE_PWA.csp.connectShared, ...SITE_PWA.csp.connectSwOnly].join(' ');
const SW_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  `connect-src 'self' ${SW_CONNECT_SRC}`,
].join('; ');
/** SW 脚本及其 source map 共用同一组响应头，路径由 SITE_PWA.swUrl 派生 */
const SW_HEADER_SOURCE = `${SITE_PWA.swUrl.slice(0, SITE_PWA.swUrl.lastIndexOf('/'))}/:path*`;
/** 接口一律 no-store：支付回调、订单状态与 Webhook 不能被 CDN 复用 */
const API_CACHE = SITE_CDN_CACHE.api;

// 软刷新走 router.refresh()，只换 RSC 数据，不会重新加载客户端 JS bundle。
// Next.js 会在 RSC 响应里比对 buildId，不一致才降级为 MPA 导航去取新 bundle；
// 因此每次构建都要写入新的 .next/BUILD_ID（不依赖构建平台是否复用旧产物）。
// BUILD_ID 环境变量可显式指定，便于 CI 用提交号作为版本标识。
const generateBuildId = async () =>
  process.env.BUILD_ID ?? `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;

const nextConfig: NextConfig = {
  ...staticExportConfig,
  reactStrictMode: true,
  generateBuildId,
  // 不输出浏览器 source map：避免源码经 DCDN 公开，同时减小部署产物与上传体积
  productionBrowserSourceMaps: false,
  devIndicators: false,
  // 隐藏 X-Powered-By，减少无谓的响应头
  poweredByHeader: false,
  allowedDevOrigins,
  turbopack: {
    root: __dirname,
    rules: {
      // 首帧脚本、字体与 Live2D 资源都以 ?url 引入，由 Turbopack 输出成带内容哈希的资源。
      // 注意：服务端模块里的 ?url 结果是 /server/assets/<name>（编译产物内部路径，直接请求 404），
      // 要消费它的地方需归一成 /_next/static/media/<name>，见 src/app/browser-unsupported/route.ts。
      '*': {
        condition: {
          path: /src\/(?:assets\/fonts|scripts|vendor\/live2d\/assets)\//,
          query: '?url',
        },
        type: 'asset',
      },
    },
  },
  images: {
    // Serve local WebP assets directly; FaaS runtimes cannot reliably persist
    // Next.js's on-demand image optimization cache.
    unoptimized: true,
    // Next.js 16 起必须显式声明用到的 quality。
    qualities: [80],
    deviceSizes: [448, 640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    remotePatterns: [],
  },
  // 裸域自动补 www 放在 src/proxy.ts：主机名需要「不带 www 就加 www」的
  // 通用判断，next.config 的 redirects 只能按写死的 host 精确匹配，换域名
  // 就得改规则。境内走 DCDN、境外直连 Vercel 的分流在 DNS 层完成，
  // 这里不配置平台/地域跳转。
  async headers() {
    const isProd = process.env.NODE_ENV === 'production';

    // CSP：生产环境强制启用，开发环境用 Report-Only 避免阻断调试。
    // 跨域来源集中在 SITE_PWA.csp 维护，这里按指令拼装：
    //  - script/frame：页面直接加载 <script> 与 iframe 所需的来源；
    //  - connect：页面 fetch/WebSocket 上报（音乐 CDN 只在 SW 里出现，不放进页面 CSP）。
    // va.vercel-scripts.com 只在 Vercel 统计的调试链路（mode=development，即预览部署）上加载脚本与上报；
    // 生产走同源 /_vercel/insights/*、/_vercel/speed-insights/*，由 'self' 覆盖。漏配不会报错，只会让统计静默归零。
    const PAGE_SCRIPT_SRC = SITE_PWA.csp.script.join(' ');
    const PAGE_CONNECT_SRC = SITE_PWA.csp.connectShared.join(' ');
    const PAGE_FRAME_SRC = SITE_PWA.csp.frame.join(' ');
    const cspHeader = {
      key: isProd ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only',
      value: [
        "default-src 'self'",
        `script-src 'self' 'unsafe-eval' 'unsafe-inline' ${PAGE_SCRIPT_SRC}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "media-src 'self' data: blob: https:",
        "font-src 'self' data:",
        `connect-src 'self' ${PAGE_CONNECT_SRC}`,
        "worker-src 'self' blob:",
        PAGE_FRAME_SRC ? `frame-src ${PAGE_FRAME_SRC}` : "frame-src 'none'",
        "manifest-src 'self'",
        "frame-ancestors 'none'",
        'base-uri \'self\'',
        'form-action \'self\'',
        isProd ? 'upgrade-insecure-requests' : '',
      ]
        .filter(Boolean)
        .join('; '),
    };

    return [
      {
        // 接口响应与支付回调必须实时，CDN/浏览器都不能缓存
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: API_CACHE }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          cspHeader,
        ],
      },
      {
        // Serwist 通过 Route Handler 在 /service-worker/sw.js 提供 Service Worker。
        // 放在通用规则之后，严格 CSP 才会覆盖页面的宽松 CSP。
        source: SW_HEADER_SOURCE,
        headers: [
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: SW_CACHE,
          },
          {
            key: 'Content-Security-Policy',
            value: SW_CSP,
          },
        ],
      },
      // 图标、启动图、字体与 Live2D 资源都随源码进入 _next/static/media，
      // 由 Next 自带 immutable 缓存；这里不再需要单独的静态目录缓存规则。
    ];
  },
};

// 把 esbuild 声明为 serverExternalPackages，确保 Serwist 在 Next 的服务端构建中
// 能动态加载原生 esbuild 来编译 app/sw.ts。
export default withSerwist(nextConfig);
