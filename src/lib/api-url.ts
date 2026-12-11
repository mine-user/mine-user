import { SITE_API_BASE_URL } from '@/config/site';

/**
 * 把同源 API 路径解析为完整请求地址。
 * GitHub Pages（静态导出）构建时 SITE_API_BASE_URL 指向主站，
 * fetch 跨域调用仍由 Vercel 提供的服务端能力；其余环境为空串，保持相对路径。
 */
export function apiUrl(path: string): string {
  return SITE_API_BASE_URL ? `${SITE_API_BASE_URL}${path}` : path;
}
