import assert from "node:assert/strict";
import { FeishuClient } from "../server/integrations/feishu/client";
import { listBitableRecords } from "../server/integrations/feishu/bitable";
import { clearTenantAccessTokenCache } from "../server/integrations/feishu/token";
import type { FeishuConfig } from "../server/integrations/feishu/config";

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

console.log("Feishu integration tests passed: token cache and Bitable pagination.");
