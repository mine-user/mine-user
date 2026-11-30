import type { RoutePayload } from "@/lib/types";
import { PostPage } from "@/pages/PostPage";
import { TagsPage } from "@/pages/TagsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { Search } from "@/components/ui/Search";
import { AppShell } from "./app-shell";

/**
 * 构建期 SSG 入口始终使用同步组件，确保静态 HTML 包含完整页面内容。
 * 浏览器入口另用 app-client.tsx 的懒加载版本，不改变 HTML 输出。
 */
export function App({ payload }: { payload: RoutePayload }) {
  return (
    <AppShell
      payload={payload}
      PostPageComponent={PostPage}
      TagsPageComponent={TagsPage}
      NotFoundPageComponent={NotFoundPage}
      SearchComponent={Search}
    />
  );
}
