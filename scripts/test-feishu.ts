import assert from "node:assert/strict";
import { FeishuClient } from "../server/integrations/feishu/client";
import { listBitableRecords } from "../server/integrations/feishu/bitable";
import { getDocumentInfo } from "../server/integrations/feishu/docx";
import { clearTenantAccessTokenCache } from "../server/integrations/feishu/token";
import type { FeishuConfig } from "../server/integrations/feishu/config";
import { mapPublishedRecords } from "../server/integrations/feishu/content";
import { documentBlocksToMarkdown } from "../server/integrations/feishu/docx-markdown";

const config: FeishuConfig = {
  appId: "test-app",
  appSecret: "test-secret",
  apiBaseUrl: "https://open.feishu.cn/open-apis",
  tokenUrl: "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
  publishedStatus: "已发布",
};

let tokenRequests = 0;
let recordRequests = 0;
const fetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.includes("/tenant_access_token/internal")) {
    tokenRequests += 1;
    assert.equal(init?.method, "POST");
    return Response.json({ code: 0, tenant_access_token: "test-token", expire: 7200 });
  }

  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-token");
  if (url.includes("/docx/v1/documents/") && !url.includes("/blocks")) {
    return Response.json({ code: 0, data: { document: { document_id: "doc_test", revision_id: 7 } } });
  }

  recordRequests += 1;
  const parsed = new URL(url);
  if (parsed.searchParams.has("page_token")) {
    assert.equal(parsed.searchParams.get("page_token"), "next-page");
    return Response.json({
      code: 0,
      data: { items: [{ record_id: "rec_2", fields: { title: "Second" } }], has_more: false },
    });
  }
  return Response.json({
    code: 0,
    data: {
      items: [{ record_id: "rec_1", fields: { title: "First" } }],
      has_more: true,
      page_token: "next-page",
    },
  });
};

clearTenantAccessTokenCache();
const client = new FeishuClient(config, fetcher);
const records = await listBitableRecords(client, "app-token", "table-id");
assert.deepEqual(records.map((record) => record.record_id), ["rec_1", "rec_2"]);
assert.equal(tokenRequests, 1, "tenant token should be cached for subsequent API calls");
assert.equal(recordRequests, 2, "Bitable pagination should follow the next page token");

const documentInfo = await getDocumentInfo(client, "doc_test");
assert.equal(documentInfo.revision_id, 7, "Docx revision metadata should be available for incremental sync");

const mapped = mapPublishedRecords([{
  record_id: "rec_published",
  fields: {
    "标题": "飞书文章",
    "状态": { value: [{ text: "已发布" }] },
    "doc_token": "doc_test",
    "Slug": "feishu-post",
    "发布时间": 1_765_000_000_000,
    "标签": [{ text: "测试" }, { text: "飞书" }],
  },
}], config);
assert.equal(mapped.length, 1);
assert.equal(mapped[0].slug, "feishu-post");
assert.deepEqual(mapped[0].tags, ["测试", "飞书"]);
assert.equal(mapPublishedRecords([{
  record_id: "rec_draft",
  fields: { "标题": "草稿", "状态": "草稿", "doc_token": "doc_draft" },
}], config).length, 0, "draft records must be excluded");

const markdown = documentBlocksToMarkdown([
  { block_id: "p1", block_type: 3, heading1: { elements: [{ text_run: { content: "文章标题" } }] } },
  { block_id: "p2", block_type: 2, text: { elements: [{ text_run: { content: "正文内容" } }] } },
  { block_id: "p3", block_type: 27, image: { token: "img_token" } },
]);
assert.match(markdown, /^# 文章标题/);
assert.match(markdown, /正文内容/);
assert.match(markdown, /feishu-media:img_token/);

console.log("Feishu integration tests passed: token cache, Bitable pagination/mapping, publish filtering, Docx revision lookup, and Markdown conversion.");
