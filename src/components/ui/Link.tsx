import type { AnchorHTMLAttributes, MouseEvent } from "react";

/**
 * 站内链接 —— 替代 next/link。
 *
 * 本项目是「多页静态站点」：每个 URL 都有独立的预渲染 HTML，
 * 因此链接就是普通 <a>（整页跳转），语义更直白，也不会有客户端路由的状态问题。
 * 额外保留了 next/link 的一个体验点：鼠标悬停时预取目标文档。
 */

const prefetched = new Set<string>();

/** 预取站内文档（同一 URL 只预取一次）。 */
export function prefetch(href: string): void {
  if (typeof document === "undefined") return;
  if (!href.startsWith("/") || prefetched.has(href)) return;
  prefetched.add(href);
  const link = document.createElement("link");
  link.rel = "prefetch";
  link.as = "document";
  link.href = href;
  document.head.appendChild(link);
}

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export function Link({ href, children, onMouseEnter, ...rest }: LinkProps) {
  const handleMouseEnter = (event: MouseEvent<HTMLAnchorElement>) => {
    onMouseEnter?.(event);
    prefetch(href);
  };

  return (
    <a href={href} onMouseEnter={handleMouseEnter} {...rest}>
      {children}
    </a>
  );
}
