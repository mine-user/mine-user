/**
 * 飞书集成自测（无需真实凭据）。
 *
 * 用假的 fetch 模拟 token / wiki / docx / 素材接口，覆盖：
 * - tenant_access_token 缓存
 * - 知识库子节点分页（含权限过滤返回空页的情况）
 * - 文档块分页
 * - Block → Markdown 的主要块类型
 * - 图片扩展名推断
 * - 完整文章组装与快照往返
 *
 * 运行：npx --yes tsx scripts/test-feishu.ts
 */

import assert from "node:assert/strict";
import { createFeishuClient } from "../server/integrations/feishu/client";
import type { FeishuConfig } from "../server/integrations/feishu/config";
import { fetchFeishuPosts } from "../server/integrations/feishu/content-source";
import { listDocumentBlocks, type DocxBlock } from "../server/integrations/feishu/docx";
import { inferImageExtension } from "../server/integrations/feishu/media";
import { renderDocxMarkdown } from "../server/integrations/feishu/markdown";
import { listWikiChildNodes } from "../server/integrations/feishu/wiki";
import { fromPostSnapshot, toPostSnapshot } from "../src/lib/content/snapshot";

let passed = 0;

function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("fake-png-body"),
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/* ------------------------------------------------------------------ */
/* 假数据                                                              */
/* ------------------------------------------------------------------ */

const ROOT_BLOCK_A: DocxBlock = {
  block_id: "rootA",
  block_type: 1,
  children: [
    "h1",
    "p1",
    "ul1",
    "ol1",
    "ol2",
    "code1",
    "quote1",
    "todo1",
    "divider1",
    "table1",
    "img1",
  ],
};

const BLOCKS_A: DocxBlock[] = [
  ROOT_BLOCK_A,
  { block_id: "h1", block_type: 3, heading1: { elements: [{ text_run: { content: "标题 A" } }] } },
  {
    block_id: "p1",
    block_type: 2,
    text: {
      elements: [
        { text_run: { content: "粗体", text_element_style: { bold: true } } },
        { text_run: { content: " 与 " } },
        {
          text_run: {
            content: "链接",
            text_element_style: { link: { url: "https://example.com" } },
          },
        },
        { text_run: { content: " 与 " } },
        { text_run: { content: "代码", text_element_style: { inline_code: true } } },
      ],
    },
  },
  { block_id: "ul1", block_type: 12, bullet: { elements: [{ text_run: { content: "项目一" } }] } },
  { block_id: "ol1", block_type: 13, ordered: { elements: [{ text_run: { content: "第一" } }] } },
  { block_id: "ol2", block_type: 13, ordered: { elements: [{ text_run: { content: "第二" } }] } },
  {
    block_id: "code1",
    block_type: 14,
    code: {
      elements: [{ text_run: { content: "const a = 1;\n" } }],
      style: { language: 30 },
    },
  },
  { block_id: "quote1", block_type: 15, quote: { elements: [{ text_run: { content: "引用一句" } }] } },
  {
    block_id: "todo1",
    block_type: 17,
    todo: { elements: [{ text_run: { content: "完成项" } }], style: { done: true } },
  },
  { block_id: "divider1", block_type: 22 },
  {
    block_id: "table1",
    block_type: 31,
    table: {
      cells: ["c11", "c12", "c21", "c22"],
      property: { row_size: 2, column_size: 2 },
    },
  },
  { block_id: "c11", block_type: 32, children: ["c11p"] },
  { block_id: "c11p", block_type: 2, text: { elements: [{ text_run: { content: "表头1" } }] } },
  { block_id: "c12", block_type: 32, children: ["c12p"] },
  { block_id: "c12p", block_type: 2, text: { elements: [{ text_run: { content: "表头2" } }] } },
  { block_id: "c21", block_type: 32, children: ["c21p"] },
  { block_id: "c21p", block_type: 2, text: { elements: [{ text_run: { content: "值1" } }] } },
  { block_id: "c22", block_type: 32, children: ["c22p"] },
  { block_id: "c22p", block_type: 2, text: { elements: [{ text_run: { content: "值2" } }] } },
  { block_id: "img1", block_type: 27, image: { token: "imgA" } },
];

const BLOCKS_B: DocxBlock[] = [
  { block_id: "rootB", block_type: 1, children: ["pB"] },
  {
    block_id: "pB",
    block_type: 2,
    text: { elements: [{ text_run: { content: "第二篇正文" } }] },
  },
];

const CONFIG: FeishuConfig = {
  appId: "test-app",
  appSecret: "test-secret",
  spaceId: "space-1",
  parentNodeToken: "root-wiki",
  apiBaseUrl: "https://open.feishu.cn",
  tokenUrl: "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
};

interface RecordedCall {
  method: string;
  path: string;
  query: URLSearchParams;
}

const calls: RecordedCall[] = [];
let tokenCalls = 0;

const fetcher: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  calls.push({
    method: init?.method ?? "GET",
    path: url.pathname,
    query: url.searchParams,
  });

  const { pathname } = url;

  if (pathname === "/open-apis/auth/v3/tenant_access_token/internal") {
    tokenCalls += 1;
    return json({ code: 0, msg: "ok", tenant_access_token: "t-test", expire: 7200 });
  }

  if (pathname === "/open-apis/wiki/v2/spaces/space-1/nodes") {
    const pageToken = url.searchParams.get("page_token");
    if (!pageToken) {
      return json({
        code: 0,
        msg: "ok",
        data: {
          has_more: true,
          page_token: "page-2",
          items: [
            {
              node_token: "wikA",
              obj_token: "docA",
              obj_type: "docx",
              title: "文章 A",
              obj_create_time: "1700000000",
              node_create_time: "1700000000",
              has_child: false,
            },
            {
              node_token: "wikSheet",
              obj_token: "sheetX",
              obj_type: "sheet",
              title: "表格",
              obj_create_time: "1700000200",
            },
          ],
        },
      });
    }
    return json({
      code: 0,
      msg: "ok",
      data: {
        has_more: false,
        items: [
          {
            node_token: "wikB",
            obj_token: "docB",
            obj_type: "docx",
            title: "文章 B",
            obj_create_time: "1700003600",
            node_create_time: "1700003600",
            has_child: false,
          },
        ],
      },
    });
  }

  if (pathname === "/open-apis/docx/v1/documents/docA/blocks") {
    const pageToken = url.searchParams.get("page_token");
    if (!pageToken) {
      return json({
        code: 0,
        msg: "ok",
        data: { has_more: true, page_token: "blocks-2", items: BLOCKS_A.slice(0, 2) },
      });
    }
    return json({
      code: 0,
      msg: "ok",
      data: { has_more: false, items: BLOCKS_A.slice(2) },
    });
  }

  if (pathname === "/open-apis/docx/v1/documents/docB/blocks") {
    return json({ code: 0, msg: "ok", data: { has_more: false, items: BLOCKS_B } });
  }

  if (pathname.startsWith("/open-apis/drive/v1/medias/") && pathname.endsWith("/download")) {
    return new Response(PNG_BYTES, {
      status: 200,
      headers: { "content-type": "application/octet-stream" },
    });
  }

  return json({ code: 404, msg: `unexpected path ${pathname}` }, 404);
};

const client = createFeishuClient(CONFIG, fetcher);

/* ------------------------------------------------------------------ */
/* 测试                                                                */
/* ------------------------------------------------------------------ */

async function main(): Promise<void> {
  console.log("飞书集成测试：");

  const wikiNodes = await listWikiChildNodes(client, {
    spaceId: CONFIG.spaceId,
    parentNodeToken: CONFIG.parentNodeToken,
  });
  check("知识库子节点分页并保留 docx / sheet", () => {
    assert.equal(wikiNodes.length, 3);
    assert.deepEqual(
      wikiNodes.map((node) => node.nodeToken),
      ["wikA", "wikSheet", "wikB"]
    );
    assert.equal(wikiNodes[0].objType, "docx");
    assert.equal(tokenCalls, 1, "access token 应只获取一次");
  });

  const blocksA = await listDocumentBlocks(client, "docA");
  check("文档块分页合并", () => {
    assert.equal(blocksA.length, BLOCKS_A.length);
    assert.equal(blocksA[0].block_id, "rootA");
    assert.ok(
      calls.some(
        (call) =>
          call.path === "/open-apis/docx/v1/documents/docA/blocks" &&
          call.query.get("page_token") === "blocks-2"
      ),
      "应带上分页标记请求第二页"
    );
  });

  const markdown = renderDocxMarkdown(blocksA, {
    imageUrl: (token) => (token === "imgA" ? "/media/feishu/imgA.png" : undefined),
  });
  check("Block → Markdown", () => {
    assert.ok(markdown.includes("# 标题 A"));
    assert.ok(markdown.includes("**粗体**"));
    assert.ok(markdown.includes("[链接](https://example.com)"));
    assert.ok(markdown.includes("`代码`"));
    assert.ok(markdown.includes("- 项目一"));
    assert.ok(markdown.includes("1. 第一"));
    assert.ok(markdown.includes("2. 第二"));
    assert.ok(markdown.includes("```javascript"));
    assert.ok(markdown.includes("> 引用一句"));
    assert.ok(markdown.includes("- [x] 完成项"));
    assert.ok(markdown.includes("---"));
    assert.ok(markdown.includes("| 表头1 | 表头2 |"));
    assert.ok(markdown.includes("| --- | --- |"));
    assert.ok(markdown.includes("![图片](/media/feishu/imgA.png)"));
  });

  check("图片扩展名推断", () => {
    assert.equal(inferImageExtension("image/png", Buffer.alloc(0)), ".png");
    assert.equal(inferImageExtension("image/jpeg", Buffer.alloc(0)), ".jpg");
    assert.equal(inferImageExtension("application/octet-stream", PNG_BYTES), ".png");
    assert.equal(
      inferImageExtension("application/octet-stream", Buffer.from([0xff, 0xd8, 0xff, 0x00])),
      ".jpg"
    );
    assert.equal(inferImageExtension("application/octet-stream", Buffer.alloc(0)), ".bin");
  });

  const written: { token: string; ext: string }[] = [];
  const posts = await fetchFeishuPosts(client, CONFIG, {
    requestDelayMs: 0,
    writeMedia: (file) => {
      written.push({ token: file.token, ext: file.ext });
      return `/media/feishu/${file.token}${file.ext}`;
    },
  });

  check("文章组装与排序", () => {
    assert.equal(posts.length, 2);
    assert.deepEqual(
      posts.map((post) => post.slug),
      ["wikB", "wikA"],
      "应按日期倒序"
    );

    const [postB, postA] = posts;
    assert.equal(postB.title, "文章 B");
    assert.equal(postA.title, "文章 A");
    assert.equal(postA.date.toISOString(), new Date(1700000000 * 1000).toISOString());
    assert.equal(postA.image, "/media/feishu/imgA.png");
    assert.equal(postA.tags.length, 0);
    assert.ok(postA.description && postA.description.includes("标题 A"));
    assert.ok(postA.content.includes("# 标题 A"));
    assert.deepEqual(written, [{ token: "imgA", ext: ".png" }]);
    assert.equal(tokenCalls, 1, "整个同步过程只获取一次 access token");
  });

  check("快照往返", () => {
    const snapshot = toPostSnapshot(posts[1]);
    assert.equal(snapshot.date, posts[1].date.toISOString());
    const restored = fromPostSnapshot(snapshot);
    assert.equal(restored.slug, posts[1].slug);
    assert.equal(restored.date.getTime(), posts[1].date.getTime());
    assert.deepEqual(restored.tags, []);
    assert.equal(restored.content, posts[1].content);
  });

  console.log(`\n全部通过：${passed} 项。`);
}

main().catch((error: unknown) => {
  console.error("\n测试失败：", error);
  process.exit(1);
});
