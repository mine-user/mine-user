/**
 * 飞书 OpenAPI 的最小客户端。
 *
 * 只封装本项目用到的能力：自动获取并缓存 tenant_access_token、
 * 带鉴权与错误处理的 JSON 请求、二进制素材下载。
 * 所有请求都通过 `fetch` 完成，方便在测试里注入假实现。
 */

import type { FeishuConfig } from "./config";

export class FeishuError extends Error {
  readonly status?: number;
  readonly code?: number;

  constructor(message: string, status?: number, code?: number) {
    super(message);
    this.name = "FeishuError";
    this.status = status;
    this.code = code;
  }
}

interface FeishuEnvelope<T> {
  code: number;
  msg?: string;
  data: T;
}

interface TokenResponse {
  code: number;
  msg?: string;
  tenant_access_token?: string;
  /** 过期时间（秒） */
  expire?: number;
}

export interface FeishuMedia {
  data: Buffer;
  contentType: string;
}

export interface FeishuClient {
  readonly config: FeishuConfig;
  /** 获取（并缓存）tenant_access_token；force 为 true 时强制刷新 */
  getAccessToken(force?: boolean): Promise<string>;
  /** 发起 JSON 请求并返回 data 字段 */
  request<T>(
    path: string,
    query?: Record<string, string | number | undefined>,
    init?: RequestInit
  ): Promise<T>;
  /** 下载素材（图片 / 附件），返回原始字节与 Content-Type */
  download(fileToken: string): Promise<FeishuMedia>;
}

type Fetcher = typeof fetch;

/** 飞书 access token 失效相关的错误码，遇到时刷新一次 token 重试。 */
const TOKEN_INVALID_CODES = new Set([99991661, 99991663]);

export function createFeishuClient(
  config: FeishuConfig,
  fetcher: Fetcher = fetch
): FeishuClient {
  let cachedToken: { value: string; expiresAt: number } | null = null;

  async function getAccessToken(force = false): Promise<string> {
    const now = Date.now();
    if (!force && cachedToken && cachedToken.expiresAt > now) return cachedToken.value;

    const response = await fetcher(config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ app_id: config.appId, app_secret: config.appSecret }),
    });

    const text = await response.text();
    let payload: TokenResponse;
    try {
      payload = JSON.parse(text) as TokenResponse;
    } catch {
      throw new FeishuError(
        `获取飞书 access token 失败（HTTP ${response.status}）：${text.slice(0, 200)}`,
        response.status
      );
    }

    if (!response.ok || payload.code !== 0 || !payload.tenant_access_token) {
      throw new FeishuError(
        `获取飞书 access token 失败：${payload.msg ?? text.slice(0, 200)}（code=${payload.code}）`,
        response.status,
        payload.code
      );
    }

    const ttlSeconds = Math.max(60, (payload.expire ?? 7200) - 60);
    cachedToken = {
      value: payload.tenant_access_token,
      expiresAt: now + ttlSeconds * 1000,
    };
    return cachedToken.value;
  }

  function buildUrl(path: string, query?: Record<string, string | number | undefined>): URL {
    const url = new URL(config.apiBaseUrl + path);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined || value === "") continue;
      url.searchParams.set(key, String(value));
    }
    return url;
  }

  async function request<T>(
    path: string,
    query?: Record<string, string | number | undefined>,
    init: RequestInit = {}
  ): Promise<T> {
    return send<T>(path, query, init, false);
  }

  async function send<T>(
    path: string,
    query: Record<string, string | number | undefined> | undefined,
    init: RequestInit,
    retried: boolean
  ): Promise<T> {
    const accessToken = await getAccessToken();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json; charset=utf-8");
    }

    const response = await fetcher(buildUrl(path, query), {
      ...init,
      headers,
    });

    const text = await response.text();
    let payload: FeishuEnvelope<T>;
    try {
      payload = JSON.parse(text) as FeishuEnvelope<T>;
    } catch {
      throw new FeishuError(
        `飞书接口返回非 JSON（${path}，HTTP ${response.status}）：${text.slice(0, 200)}`,
        response.status
      );
    }

    if (response.status === 401 || TOKEN_INVALID_CODES.has(payload.code)) {
      if (!retried) {
        await getAccessToken(true);
        return send<T>(path, query, init, true);
      }
    }

    if (!response.ok || payload.code !== 0) {
      throw new FeishuError(
        `飞书接口调用失败（${path}）：${payload.msg ?? "未知错误"}（code=${payload.code}，HTTP ${response.status}）`,
        response.status,
        payload.code
      );
    }

    return payload.data;
  }

  async function download(fileToken: string): Promise<FeishuMedia> {
    const accessToken = await getAccessToken();
    const url = buildUrl(
      `/open-apis/drive/v1/medias/${encodeURIComponent(fileToken)}/download`
    );

    const response = await fetcher(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new FeishuError(
        `下载飞书素材失败（${fileToken}，HTTP ${response.status}）：${text.slice(0, 200)}`,
        response.status
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    const data = Buffer.from(await response.arrayBuffer());

    // 失败时部分接口仍返回 200 + JSON 错误体，这里做一次兜底识别。
    if (contentType.includes("application/json")) {
      const text = data.toString("utf8");
      try {
        const payload = JSON.parse(text) as { code?: number; msg?: string };
        if (payload.code !== undefined && payload.code !== 0) {
          throw new FeishuError(
            `下载飞书素材失败（${fileToken}）：${payload.msg ?? "未知错误"}（code=${payload.code}）`,
            response.status,
            payload.code
          );
        }
      } catch (error) {
        if (error instanceof FeishuError) throw error;
      }
    }

    return { data, contentType };
  }

  return {
    config,
    getAccessToken,
    request,
    download,
  };
}
