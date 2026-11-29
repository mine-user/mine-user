import { renderToString } from "react-dom/server";
import { App } from "./app";
import type { RoutePayload } from "./lib/types";

/**
 * 构建期渲染：把页面渲染成 HTML 字符串。
 *
 * 只在构建脚本（scripts/build-ssg.ts）里被调用，不会进浏览器包。
 * 用 renderToString 而非流式渲染：本项目是静态站点，不需要流式与 Suspense，
 * 一次性拿到完整字符串更简单，也便于嵌入路由载荷后一次性写盘。
 */
export function renderPage(payload: RoutePayload): string {
  return renderToString(<App payload={payload} />);
}
