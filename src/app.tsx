import type { RoutePayload } from "@/lib/types";
import { PathnameProvider } from "@/lib/router";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { HashScrollFix } from "@/components/layout/HashScrollFix";
import { AnchorBounce } from "@/components/layout/AnchorBounce";
import { WeChatShare } from "@/components/layout/WeChatShare";
import { Lightbox } from "@/components/ui/Lightbox";
import { HomePage } from "@/pages/HomePage";
import { TagsPage } from "@/pages/TagsPage";
import { PostPage } from "@/pages/PostPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

/**
 * 应用根组件。
 *
 * 与 Next.js 的 RootLayout 的差别：
 * - 这里 **不渲染 <html> / <body>**。文档骨架由构建期生成（src/lib/html.ts），
 *   浏览器端只负责接管 <div id="root"> 内部的内容，避免 React 与手写模板争抢 <head>。
 * - ThemeScript / QQMetas 这类需要出现在 <head> 的内容，改由构建期直接写进 HTML，
 *   不再依赖 useServerInsertedHTML（那是 Next 特有的 API）。
 */
export function App({ payload }: { payload: RoutePayload }) {
  return (
    <PathnameProvider pathname={payload.pathname}>
      <HashScrollFix />
      <AnchorBounce />
      <WeChatShare />
      <Header />
      <main className="content" aria-label="正文">
        {renderPage(payload)}
      </main>
      <Footer year={payload.year} postCount={payload.postCount} />
      <Lightbox />
    </PathnameProvider>
  );
}

function renderPage(payload: RoutePayload) {
  switch (payload.kind) {
    case "home":
      return <HomePage posts={payload.posts ?? []} />;
    case "tags":
      return <TagsPage tags={payload.tags ?? []} postsByTag={payload.postsByTag ?? {}} />;
    case "post":
      return payload.post ? <PostPage post={payload.post} /> : <NotFoundPage posts={payload.posts ?? []} />;
    case "not-found":
    default:
      return <NotFoundPage posts={payload.posts ?? []} />;
  }
}
