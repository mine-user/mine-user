import { createRoot, hydrateRoot } from "react-dom/client";
import { ClientApp } from "./app-client";
import { readEmbeddedPayload, resolvePayload } from "./lib/payload";
import { hasMarkdownCode } from "./lib/markdown/has-code";
import { setMarkdownHighlightPlugin } from "./lib/markdown/highlight-registry";

// Styles are extracted by Rsbuild and linked into each SSG page by build-ssg.ts.
import "@/styles/uno.css";
import "@/styles/base.css";
import "@/styles/modules.css";
import "@/styles/pages.css";
import "@/styles/fonts.css";

/**
 * Browser entry.
 * The embedded payload preserves synchronous hydration; code grammars are fetched
 * before hydration only for an article that actually contains a code block.
 */
async function mount(payload: Parameters<typeof ClientApp>[0]["payload"]) {
  if (payload.kind === "post" && payload.post && hasMarkdownCode(payload.post.content)) {
    const { rehypeSelectiveHighlight } = await import("./lib/markdown/highlight");
    setMarkdownHighlightPlugin(rehypeSelectiveHighlight);
  }

  const container = document.getElementById("root");
  if (!container) return;

  const element = <ClientApp payload={payload} />;

  // Existing SSG markup is hydrated; development mode falls back to a fresh render.
  if (container.childElementCount > 0) {
    hydrateRoot(container, element);
  } else {
    createRoot(container).render(element);
  }
}

const embedded = readEmbeddedPayload();
if (embedded) {
  void mount(embedded);
} else {
  void resolvePayload().then(mount);
}
