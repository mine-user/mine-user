import { randomBytes } from 'node:crypto';
import { withSerwist } from '@serwist/turbopack';
import type { NextConfig } from 'next';

// —— GitHub Pages 静态导出（唯一部署目标）——
// 站点全量静态化：output: 'export' + trailingSlash（Pages 无服务端路由重写，
// /about/ 需落到 about/index.html）。CSP 以 <meta> 形式在 layout 下发
// （Pages 无法自定义响应头），见 src/lib/csp.ts。
// basePath 取 GITHUB_REPOSITORY 的仓库名段（owner/repo → /repo），
// 对应 Pages 项目站点 URL https://owner.github.io/repo/；CI 会同时注入
// NEXT_PUBLIC_BASE_PATH（客户端 bundle 内联用），可用其显式覆盖。
const githubPagesBasePath = process.env.NEXT_PUBLIC_BASE_PATH
  ?? (process.env.GITHUB_REPOSITORY
    ? `/${process.env.GITHUB_REPOSITORY.split('/')[1]!}`
    : '');

// 软刷新走 router.refresh()，只换 RSC 数据，不会重新加载客户端 JS bundle。
// Next.js 会在 RSC 响应里比对 buildId，不一致才降级为 MPA 导航去取新 bundle；
// 因此每次构建都要写入新的 .next/BUILD_ID（不依赖构建平台是否复用旧产物）。
// BUILD_ID 环境变量可显式指定，便于 CI 用提交号作为版本标识。
const generateBuildId = async () =>
  process.env.BUILD_ID ?? `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;

const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  ...(githubPagesBasePath ? { basePath: githubPagesBasePath } : {}),
  reactStrictMode: true,
  generateBuildId,
  productionBrowserSourceMaps: false,
  devIndicators: false,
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
};

// 把 esbuild 声明为 serverExternalPackages，确保 Serwist 在 Next 的服务端构建中
// 能动态加载原生 esbuild 来编译 app/sw.ts。
export default withSerwist(nextConfig);
