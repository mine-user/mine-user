export interface FeishuConfig {
  appId: string;
  appSecret: string;
  apiBaseUrl: string;
  tokenUrl: string;
  bitableAppToken?: string;
  bitableTableId?: string;
  documentField?: string;
  publishedStatus: string;
}

function optional(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}

/** Read server-only Feishu settings. Never import this module from browser code. */
export function getFeishuConfig(): FeishuConfig {
  const appId = optional(process.env.FEISHU_APP_ID);
  const appSecret = optional(process.env.FEISHU_APP_SECRET);
  if (!appId || !appSecret) {
    throw new Error("Feishu is not configured. Set FEISHU_APP_ID and FEISHU_APP_SECRET on the server.");
  }

  return {
    appId,
    appSecret,
    apiBaseUrl: (optional(process.env.FEISHU_API_BASE_URL) ?? "https://open.feishu.cn/open-apis").replace(/\/$/, ""),
    tokenUrl: optional(process.env.FEISHU_TOKEN_URL) ?? "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
    bitableAppToken: optional(process.env.FEISHU_BITABLE_APP_TOKEN),
    bitableTableId: optional(process.env.FEISHU_BITABLE_TABLE_ID),
    documentField: optional(process.env.FEISHU_DOCUMENT_FIELD) ?? "doc_token",
    publishedStatus: optional(process.env.FEISHU_PUBLISHED_STATUS) ?? "已发布",
  };
}

export function getFeishuBitableConfig(config = getFeishuConfig()): {
  appToken: string;
  tableId: string;
} {
  if (!config.bitableAppToken || !config.bitableTableId) {
    throw new Error("Feishu Bitable is not configured. Set FEISHU_BITABLE_APP_TOKEN and FEISHU_BITABLE_TABLE_ID.");
  }
  return { appToken: config.bitableAppToken, tableId: config.bitableTableId };
}
