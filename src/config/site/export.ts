/**
 * 构建环境开关（GitHub Pages 静态导出）。
 * 仅可被 Next 打包的模块（客户端组件 / 服务端组件 / route handler）引用；
 * src/app/sw.ts 走 esbuild 单独编译、process.env 不会被注入，禁止 import 本文件
 * （SW 侧的 basePath 由 service-worker/[path]/route.ts 以 esbuild define 注入）。
 */

/** 是否处于静态导出构建（CI 设 NEXT_STATIC_EXPORT=1，见 .github/workflows/main.yml） */
export const IS_STATIC_EXPORT = process.env.NEXT_STATIC_EXPORT === '1';

/**
 * GitHub Pages 项目站点前缀（如 /mine-user）；主站与本地构建为空串。
 * 必须读 NEXT_PUBLIC_* 变量：客户端 bundle 只内联 NEXT_PUBLIC_*，
 * CI 会同时设置 NEXT_STATIC_EXPORT 与 NEXT_PUBLIC_BASE_PATH。
 */
export const SITE_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/**
 * Pages 版构建期预生成的静态 API 前缀（项目自建，见
 * tooling/pages-export/generate-static-api.ts）：歌单、歌词与捐赠渠道开关
 * 在 CI 构建期写入 out/api 目录下的各 .json 文件，前端同源 fetch，不依赖主站。
 * 主站 / 本地为空串（保持同源动态路由）。支付下单、留言等需要密钥与
 * 服务端状态的能力无法静态自建（见 docs/github-pages-deploy.md）。
 */
export const STATIC_API_PREFIX = SITE_BASE_PATH ? `${SITE_BASE_PATH}/api` : '';
