import type { RoutePayload } from "@/lib/types";
import { PostPage } from "@/pages/PostPage";
import { AppShell } from "./app-shell";

/**
 * 构建期 SSG 入口使用同步文章组件，确保 renderToString 输出完整文章 HTML。
 * 浏览器入口另用 app-client.tsx 的懒加载版本。
 */
export function App({ payload }: { payload: RoutePayload }) {
  return <AppShell payload={payload} PostPageComponent={PostPage} />;
}
