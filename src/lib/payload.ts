/**
 * 路由载荷（客户端）。
 *
 * 生产环境：构建期把载荷直接内联进 HTML 的 <script id="__ROUTE_PAYLOAD__">，
 *          浏览器端零请求即可拿到数据并完成 hydration。
 * 开发环境：Rsbuild 开发服务器没有预渲染步骤，退化为读取 /__route-data.json。
 */

import type { RoutePayload } from "./types";

export const PAYLOAD_ELEMENT_ID = "__ROUTE_PAYLOAD__";
export const DEV_ROUTE_DATA_URL = "/__route-data.json";

/** 读取内联的路由载荷；解析失败返回 null（不抛错，避免白屏）。 */
export function readEmbeddedPayload(): RoutePayload | null {
  const element = document.getElementById(PAYLOAD_ELEMENT_ID);
  const text = element?.textContent;
  if (!text) return null;
  try {
    return JSON.parse(text) as RoutePayload;
  } catch {
    return null;
  }
}

function normalizePath(pathname: string): string {
  if (!pathname) return "/";
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : withSlash;
}

/** 取到当前页面的载荷：优先内联，其次开发数据文件，最后兜底 404。 */
export async function resolvePayload(): Promise<RoutePayload> {
  const embedded = readEmbeddedPayload();
  if (embedded) return embedded;

  const pathname = normalizePath(window.location.pathname);
  try {
    const response = await fetch(DEV_ROUTE_DATA_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as Record<string, RoutePayload>;
    const hit = data[pathname];
    if (hit) return hit;
  } catch {
    // 开发数据文件不可用时走 404 兜底
  }
  return {
    kind: "not-found",
    pathname,
    year: new Date().getUTCFullYear(),
    postCount: 0,
    posts: [],
  };
}
