import { lazy } from "react";
import type { RoutePayload } from "@/lib/types";
import { AppShell } from "./app-shell";

const PostPage = lazy(() =>
  import("@/pages/PostPage").then((module) => ({ default: module.PostPage }))
);

/** 浏览器专用入口：文章页及 Markdown 渲染依赖仅在文章路由加载。 */
export function ClientApp({ payload }: { payload: RoutePayload }) {
  return <AppShell payload={payload} PostPageComponent={PostPage} />;
}
