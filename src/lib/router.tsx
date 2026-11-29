/**
 * 极简路由上下文 —— 替代 next/navigation 的 usePathname。
 *
 * 本项目是「多页静态站点」：每个 URL 都是一份独立构建出来的 HTML，
 * 客户端不做路由跳转，因此这里不需要 history 路由、也不需要参数匹配，
 * 只需要把「当前页面的 pathname」告诉组件。
 */

import { createContext, useContext, type ReactNode } from "react";

const PathnameContext = createContext<string>("/");

export function PathnameProvider({
  pathname,
  children,
}: {
  pathname: string;
  children: ReactNode;
}) {
  return <PathnameContext.Provider value={pathname}>{children}</PathnameContext.Provider>;
}

/** 当前页面的 pathname（形如 "/"、"/tags"、"/some-slug"）。 */
export function usePathname(): string {
  return useContext(PathnameContext);
}

/** 去掉末尾斜杠并保证以 "/" 开头（"/" 保持不变）。 */
export function normalizePathname(pathname: string): string {
  if (!pathname) return "/";
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : withSlash;
}
