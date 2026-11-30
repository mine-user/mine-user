import type { FeishuConfig } from "./config";

interface TokenResponse {
  code?: number;
  msg?: string;
  tenant_access_token?: string;
  access_token?: string;
  expire?: number;
  expires_in?: number;
}

interface CachedToken {
  value: string;
  expiresAt: number;
}

let cachedToken: CachedToken | undefined;
let pendingToken: Promise<string> | undefined;

/** Obtain and cache the app's tenant token; secrets and tokens are never logged. */
export async function getTenantAccessToken(
  config: FeishuConfig,
  fetcher: typeof fetch = fetch
): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  if (pendingToken) return pendingToken;

  pendingToken = (async () => {
    const response = await fetcher(config.tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ app_id: config.appId, app_secret: config.appSecret }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(`Feishu token request failed with HTTP ${response.status}.`);
    }

    const payload = await response.json() as TokenResponse;
    const token = payload.tenant_access_token ?? payload.access_token;
    const lifetime = payload.expire ?? payload.expires_in;
    if (payload.code !== undefined && payload.code !== 0) {
      throw new Error(`Feishu token request failed: ${payload.msg ?? "unknown API error"} (code ${payload.code}).`);
    }
    if (!token || !lifetime || lifetime <= 0) {
      throw new Error("Feishu token response did not contain a valid access token and expiry.");
    }

    cachedToken = { value: token, expiresAt: Date.now() + lifetime * 1000 };
    return token;
  })();

  try {
    return await pendingToken;
  } finally {
    pendingToken = undefined;
  }
}

/** Test helper: clear process-local credentials between isolated tests. */
export function clearTenantAccessTokenCache(): void {
  cachedToken = undefined;
  pendingToken = undefined;
}
