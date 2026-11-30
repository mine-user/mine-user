import type { FeishuConfig } from "./config";
import { getTenantAccessToken } from "./token";

export interface FeishuApiResponse<T> {
  code: number;
  msg?: string;
  data: T;
}

export class FeishuApiError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly httpStatus: number
  ) {
    super(message);
    this.name = "FeishuApiError";
  }
}

export class FeishuClient {
  constructor(
    private readonly config: FeishuConfig,
    private readonly fetcher: typeof fetch = fetch
  ) {}

  async request<T>(pathname: string, init: RequestInit = {}): Promise<T> {
    const token = await getTenantAccessToken(this.config, this.fetcher);
    const url = new URL(pathname.replace(/^\//, ""), this.config.apiBaseUrl + "/");
    const response = await this.fetcher(url, {
      ...init,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json; charset=utf-8" } : {}),
        ...init.headers,
        authorization: `Bearer ${token}`,
      },
      signal: init.signal ?? AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      throw new FeishuApiError(`Feishu API request failed with HTTP ${response.status}.`, -1, response.status);
    }

    const payload = await response.json() as FeishuApiResponse<T>;
    if (payload.code !== 0) {
      throw new FeishuApiError(
        `Feishu API error: ${payload.msg ?? "unknown error"} (code ${payload.code}).`,
        payload.code,
        response.status
      );
    }
    return payload.data;
  }

  async download(pathname: string): Promise<ArrayBuffer> {
    const token = await getTenantAccessToken(this.config, this.fetcher);
    const response = await this.fetcher(new URL(pathname.replace(/^\//, ""), this.config.apiBaseUrl + "/"), {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      throw new FeishuApiError(`Feishu media download failed with HTTP ${response.status}.`, -1, response.status);
    }
    return response.arrayBuffer();
  }
}
