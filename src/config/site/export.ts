/**
 * 构建环境开关（GitHub Pages 静态导出）。
 * 仅可被 Next 打包的模块（客户端组件 / 服务端组件 / route handler）引用；
 * src/app/sw.ts 走 esbuild 单独编译、process.env 不会被注入，禁止 import 本文件
 * （SW 侧的 basePath 由 service-worker/[path]/route.ts 以 esbuild define 注入）。
 */

/** 是否处于静态导出构建（CI 设 NEXT_STATIC_EXPORT=1，见 .github/workflows/main.yml） */
export const IS_STATIC_EXPORT = process.env.NEXT_STATIC_EXPORT === '1';

/**
 * 部署形态（客户端可见）。NEXT_STATIC_EXPORT 不是 NEXT_PUBLIC_* 变量，
 * 不会内联进客户端 bundle（客户端求值为 undefined），因此客户端侧的
 * 形态判断必须用本信号：CI 的 Pages 构建注入 NEXT_PUBLIC_SITE_DEPLOY=pages，
 * Vercel / 本地构建不注入（空串）。与 IS_STATIC_EXPORT 服务端判定等价，
 * 但客户端与服务端求值一致，避免 hydration 分支漂移。
 */
export const SITE_DEPLOY = process.env.NEXT_PUBLIC_SITE_DEPLOY ?? '';

/** 是否 GitHub Pages 静态导出部署（客户端 / 服务端同值） */
export const IS_PAGES_DEPLOY = SITE_DEPLOY === 'pages';

/**
 * GitHub Pages 项目站点前缀（如 /mine-user）；主站与本地构建为空串。
 * 必须读 NEXT_PUBLIC_* 变量：客户端 bundle 只内联 NEXT_PUBLIC_*，
 * CI 会同时设置 NEXT_STATIC_EXPORT 与 NEXT_PUBLIC_BASE_PATH。
 */
export const SITE_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/**
 * Pages 版部署前缀。静态 API 仅剩捐赠渠道开关（generate-static-api.ts
 * 构建期写 out/api/donate/config.json，渠道开关取仓库 Secrets 的存在性）；
 * 音乐歌单/歌词/播放地址不预生成，前端 JSONP 直连 QQ 在线获取
 * （client-qq-music.ts / client-qq-vkey.ts，游客态）。
 * 主站 / 本地为空串（保持同源动态路由）。支付下单、留言等需要密钥与
 * 服务端状态的能力无法静态自建（见 docs/github-pages-deploy.md）。
 *
 * 信号用 IS_PAGES_DEPLOY（NEXT_PUBLIC_SITE_DEPLOY 内联，客户端可见）而非
 * SITE_BASE_PATH 非空：自定义域名部署后 basePath 为空串，旧判据会让
 * Pages 构建误走主站同源 API 分支（GET /api/music/playlist 在静态托管上
 * 404）。前缀值本身仍由 SITE_BASE_PATH 派生（子路径部署时保留 /<repo>/api）。
 */
export const STATIC_API_PREFIX = IS_PAGES_DEPLOY
  ? `${SITE_BASE_PATH}/api`
  : '';
