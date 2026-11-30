import { lazy } from "react";
import type { RoutePayload } from "@/lib/types";
import { AppShell } from "./app-shell";

const PostPage = lazy(() =>
  import("@/pages/PostPage").then((module) => ({ default: module.PostPage }))
);
const TagsPage = lazy(() =>
  import("@/pages/TagsPage").then((module) => ({ default: module.TagsPage }))
);
const NotFoundPage = lazy(() =>
  import("@/pages/NotFoundPage").then((module) => ({ default: module.NotFoundPage }))
);

/**
 * 浏览器入口：文章、标签和 404 页面按路由独立异步加载；搜索面板由按钮按需触发。
 * 首页及全站交互外壳保持在初始入口，保证常用首屏尽快可交互。
 */
export function ClientApp({ payload }: { payload: RoutePayload }) {
  return (
    <AppShell
      payload={payload}
      PostPageComponent={PostPage}
      TagsPageComponent={TagsPage}
      NotFoundPageComponent={NotFoundPage}
    />
  );
}
