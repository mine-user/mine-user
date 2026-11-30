import assert from "node:assert/strict";
import { renderPage } from "../src/entry-server";

const html = renderPage({
  kind: "post",
  pathname: "/highlight-smoke-test",
  year: 2026,
  postCount: 1,
  post: {
    slug: "highlight-smoke-test",
    title: "Highlight smoke test",
    date: "2026-12-01T00:00:00.000Z",
    dateLabel: "2026-12-01",
    excerpt: "Syntax highlighting fixture",
    tags: [],
    content: "```js\nconst answer = 42;\n```",
    readingMinutes: 1,
  },
});

assert.match(html, /hljs-keyword/, "JavaScript code fences should be highlighted during SSG");
assert.match(html, /language-js/, "The original language class should be preserved");
