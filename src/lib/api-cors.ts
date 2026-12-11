import { NextResponse } from 'next/server';

/**
 * GitHub Pages（https://mine-user.github.io）跨域访问主站 API 的 preflight 短路。
 * Access-Control-Allow-Origin 由 next.config headers() 对 /api/:path* 静态附加
 * （API 不读 Cookie，通配符安全）；这里只需保证浏览器 preflight 的
 * OPTIONS 请求拿到 2xx，否则 POST JSON 会直接被 CORS 拦截。
 * 由各带 POST-JSON 的 route re-export（intent / create / contact）。
 */
export function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  });
}
