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

/** Browser entry: page bundles load by route; the search panel loads only after interaction. */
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
