import { Suspense, type ComponentType } from "react";
import type { PostDetail, PostSummary, RoutePayload, TagInfo } from "@/lib/types";
import { PathnameProvider } from "@/lib/router";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { HashScrollFix } from "@/components/layout/HashScrollFix";
import { AnchorBounce } from "@/components/layout/AnchorBounce";
import { Lightbox } from "@/components/ui/Lightbox";
import { HomePage } from "@/pages/HomePage";

type PostPageComponent = ComponentType<{ post: PostDetail }>;
type TagsPageComponent = ComponentType<{
  tags: TagInfo[];
  postsByTag: Record<string, PostSummary[]>;
}>;
type NotFoundPageComponent = ComponentType<{ posts: PostSummary[] }>;

/**
 * Shared application shell.
 * SSG injects synchronous components; the browser entry injects route-level lazy components.
 * The search panel is loaded by Header only after an explicit user interaction.
 */
export function AppShell({
  payload,
  PostPageComponent,
  TagsPageComponent,
  NotFoundPageComponent,
}: {
  payload: RoutePayload;
  PostPageComponent: PostPageComponent;
  TagsPageComponent: TagsPageComponent;
  NotFoundPageComponent: NotFoundPageComponent;
}) {
  return (
    <PathnameProvider pathname={payload.pathname}>
      <HashScrollFix />
      <AnchorBounce />
      <Header />
      <main className="content" aria-label="正文">
        {renderPage(payload, PostPageComponent, TagsPageComponent, NotFoundPageComponent)}
      </main>
      <Footer year={payload.year} postCount={payload.postCount} />
      <Lightbox />
    </PathnameProvider>
  );
}

function renderPage(
  payload: RoutePayload,
  PostPageComponent: PostPageComponent,
  TagsPageComponent: TagsPageComponent,
  NotFoundPageComponent: NotFoundPageComponent
) {
  switch (payload.kind) {
    case "home":
      return <HomePage posts={payload.posts ?? []} />;
    case "tags":
      return (
        <Suspense fallback={null}>
          <TagsPageComponent tags={payload.tags ?? []} postsByTag={payload.postsByTag ?? {}} />
        </Suspense>
      );
    case "post":
      return payload.post ? (
        <Suspense fallback={null}>
          <PostPageComponent post={payload.post} />
        </Suspense>
      ) : (
        <Suspense fallback={null}>
          <NotFoundPageComponent posts={payload.posts ?? []} />
        </Suspense>
      );
    case "not-found":
    default:
      return (
        <Suspense fallback={null}>
          <NotFoundPageComponent posts={payload.posts ?? []} />
        </Suspense>
      );
  }
}
