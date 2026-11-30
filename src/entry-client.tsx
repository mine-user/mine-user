import { createRoot, hydrateRoot } from "react-dom/client";
import { ClientApp } from "./app-client";
import { readEmbeddedPayload, resolvePayload } from "./lib/payload";

// 样式入口：构建期由 Rsbuild 抽取为 static/css/*.css，
// SSG 阶段再由 build-ssg.ts 解析产物 HTML，把 <link> 写进每个静态页面。
import "@/styles/uno.css";
import "@/styles/base.css";
import "@/styles/modules.css";
import "@/styles/pages.css";
import "@/styles/fonts.css";

/**
 * 浏览器入口。
 *
 * 生产环境：HTML 里已内联路由载荷，直接同步挂载 → 无二次请求、无闪烁。
 * 开发环境：Rsbuild 开发服务器没有预渲染步骤，退化为读取 /__route-data.json。
 */
function mount(payload: Parameters<typeof ClientApp>[0]["payload"]) {
  const container = document.getElementById("root");
  if (!container) return;

  const element = <ClientApp payload={payload} />;

  // 有服务端渲染的 HTML → hydration；否则（开发模式 / 空容器）→ 全新渲染
  if (container.childElementCount > 0) {
    hydrateRoot(container, element);
  } else {
    createRoot(container).render(element);
  }
}

const embedded = readEmbeddedPayload();
if (embedded) {
  mount(embedded);
} else {
  resolvePayload().then(mount);
}
