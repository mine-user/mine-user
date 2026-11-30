import { Suspense, type ComponentType } from "react";
import type { PostDetail, RoutePayload } from "@/lib/types";
import { PathnameProvider } from "@/lib/router";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { HashScrollFix } from "@/components/layout/HashScrollFix";
import { AnchorBounce } from "@/components/layout/AnchorBounce";
import { Lightbox } from "@/components/ui/Lightbox";
import { HomePage } from "@/pages/HomePage";
import { TagsPage } from "@/pages/TagsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

type PostPageComponent = ComponentType<{ post: PostDetail }>;

/**
 * 应用共享外壳。文章页组件由入口注入：
 * SSG 使用同步组件，浏览器入口使用异步组件，避免文章 Markdown 依赖进入首页入口。
 */
export function AppShell({
  payload,
  PostPageComponent,
}: {
  payload: RoutePayload;
  PostPageComponent: PostPageComponent;
}) {
  return (
    <PathnameProvider pathname={payload.pathname}>
      <HashScrollFix />
      <AnchorBounce />
      <Header />
      <main className="content" aria-label="正文">
        {renderPage(payload, PostPageComponent)}
      </main>
      <Footer year={payload.year} postCount={payload.postCount} />
      <Lightbox />
    </PathnameProvider>
  );
}

function renderPage(payload: RoutePayload, PostPageComponent: PostPageComponent) {
  switch (payload.kind) {
    case "home":
      return <HomePage posts={payload.posts ?? []} />;
    case "tags":
      return <TagsPage tags={payload.tags ?? []} postsByTag={payload.postsByTag ?? {}} />;
    case "post":
      return payload.post ? (
        <Suspense fallback={null}>
          <PostPageComponent post={payload.post} />
        </Suspense>
      ) : (
        <NotFoundPage posts={payload.posts ?? []} />
      );
    case "not-found":
    default:
      return <NotFoundPage posts={payload.posts ?? []} />;
  }
}
