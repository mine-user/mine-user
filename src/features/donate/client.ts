import type {
  CreateDonationRequest,
  CreateDonationResponse,
  DonateConfig,
  DonateErrorBody,
  DonationIntent,
  DonationStatusResponse,
} from './types';
import { STATIC_API_PREFIX } from '@/config/site';

export class DonateError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'DonateError';
  }
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    // 同源请求：Pages 版的 config 走构建期预生成 JSON（STATIC_API_PREFIX），
    // 支付下单等动态端点在 Pages 上 404，由调用方错误态兜底。
    response = await fetch(input, init);
  } catch {
    throw new DonateError('网络异常，请稍后重试', 0);
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (data as DonateErrorBody | null)?.error;
    throw new DonateError(
      error?.message ?? '请求失败，请稍后重试',
      response.status,
      error?.code,
    );
  }

  return data as T;
}

/** 捐赠渠道开关：Pages 版请求构建期预生成的静态 JSON（项目自建） */
const DONATE_CONFIG_ENDPOINT = STATIC_API_PREFIX
  ? `${STATIC_API_PREFIX}/donate/config.json`
  : '/api/donate/config';

export async function fetchDonateConfig(): Promise<DonateConfig> {
  return requestJson<DonateConfig>(DONATE_CONFIG_ENDPOINT);
}

/** 创建聚合下单意图（生成一张码，渠道待扫码者选择） */
export function createDonationIntent(amount: number): Promise<DonationIntent> {
  return requestJson<DonationIntent>('/api/donate/intent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount }),
  });
}

/** 收银台读取意图金额与有效期 */
export function fetchDonationIntent(token: string): Promise<DonationIntent> {
  return requestJson<DonationIntent>(
    `/api/donate/intent?token=${encodeURIComponent(token)}`,
  );
}

/** 收银台选好渠道后换取该渠道的支付参数 */
export function createDonation(input: CreateDonationRequest): Promise<CreateDonationResponse> {
  return requestJson<CreateDonationResponse>('/api/donate/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function queryDonation(token: string): Promise<DonationStatusResponse> {
  return requestJson<DonationStatusResponse>(
    `/api/donate/status?token=${encodeURIComponent(token)}`,
  );
}

/**
 * 离开收银台时尽力通知服务端，让原设备的弹窗立即显示支付失败。
 * 使用 sendBeacon，保证页面跳转/关闭时请求也能发出。
 */
export function notifyDonationCancelled(token: string): void {
  const url = `/api/donate/cancel?token=${encodeURIComponent(token)}`;
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    navigator.sendBeacon(url);
    return;
  }
  void fetch(url, { method: 'POST', keepalive: true }).catch(() => {});
}
