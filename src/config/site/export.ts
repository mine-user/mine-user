import { SITE_URL } from './identity';

/**
 * 构建环境开关（GitHub Pages 静态导出）。
 * 仅可被 Next 打包的模块（客户端组件 / 服务端组件 / route handler）引用；
 * src/app/sw.ts 走 esbuild 单独编译、process.env 不会被注入，禁止 import 本文件。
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
 * 跨域 API 基址：Pages 版前端请求主站 API（服务端能力仍由 Vercel 提供）；
 * 主站 / 本地为空串（保持同源相对路径）。NEXT_PUBLIC_API_BASE_URL 可显式覆盖。
 * 判定用 SITE_BASE_PATH 而非 IS_STATIC_EXPORT：NEXT_STATIC_EXPORT 无 NEXT_PUBLIC_
 * 前缀，客户端 bundle 不会内联，会导致服务端与客户端求值不一致。
 */
export const SITE_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? (SITE_BASE_PATH ? SITE_URL : '');
