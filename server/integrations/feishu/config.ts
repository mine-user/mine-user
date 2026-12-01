/**
 * 飞书开放平台配置。
 *
 * 仅供构建期脚本使用（scripts/sync-feishu.ts），不会进入浏览器包。
 * 缺少任一必填项时直接抛错，让构建失败，避免站点静默变成空内容。
 */

export interface FeishuConfig {
  appId: string;
  appSecret: string;
  /** 知识空间 ID */
  spaceId: string;
  /** 文章父节点 Token，只读取它的直接子节点 */
  parentNodeToken: string;
  /** 开放平台地址，私有化部署或代理时可通过 FEISHU_API_BASE_URL 覆盖 */
  apiBaseUrl: string;
  /** tenant_access_token 获取地址 */
  tokenUrl: string;
}

const DEFAULT_API_BASE_URL = "https://open.feishu.cn";

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(
      `缺少环境变量 ${key}。请参考 .env.example 配置飞书知识库对接（APP_ID / APP_SECRET / SPACE_ID / PARENT_NODE_TOKEN）。`
    );
  }
  return value;
}

export function readFeishuConfig(env: NodeJS.ProcessEnv = process.env): FeishuConfig {
  const apiBaseUrl = (env.FEISHU_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL).replace(/\/+$/, "");

  return {
    appId: required(env, "FEISHU_APP_ID"),
    appSecret: required(env, "FEISHU_APP_SECRET"),
    spaceId: required(env, "FEISHU_WIKI_SPACE_ID"),
    parentNodeToken: required(env, "FEISHU_WIKI_PARENT_NODE_TOKEN"),
    apiBaseUrl,
    tokenUrl:
      env.FEISHU_TOKEN_URL?.trim() ||
      `${apiBaseUrl}/open-apis/auth/v3/tenant_access_token/internal`,
  };
}
