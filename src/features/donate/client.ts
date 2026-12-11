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
    // 动态端点已由 assertDynamicApi 在入口短路，正常不会走到这里 404/405。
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

/**
 * GitHub Pages 静态托管无法承载动态端点：对 POST 一律返回 405（即使路径
 * 不存在），对 GET 返回 404。Pages 环境（STATIC_API_PREFIX 非空）在入口
 * 短路抛出明确错误——不发注定失败的请求污染控制台，由调用方错误态展示
 * message（打赏弹窗 / 收银台均已接入）。
 */
function assertDynamicApi(): void {
  if (STATIC_API_PREFIX) {
    throw new DonateError('在线支付仅在主站可用，请访问正式站点', 503, 'STATIC_HOST');
  }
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
  assertDynamicApi();
  return requestJson<DonationIntent>('/api/donate/intent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount }),
  });
}

/** 收银台读取意图金额与有效期 */
export function fetchDonationIntent(token: string): Promise<DonationIntent> {
  assertDynamicApi();
  return requestJson<DonationIntent>(
    `/api/donate/intent?token=${encodeURIComponent(token)}`,
  );
}

/** 收银台选好渠道后换取该渠道的支付参数 */
export function createDonation(input: CreateDonationRequest): Promise<CreateDonationResponse> {
  assertDynamicApi();
  return requestJson<CreateDonationResponse>('/api/donate/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function queryDonation(token: string): Promise<DonationStatusResponse> {
  assertDynamicApi();
  return requestJson<DonationStatusResponse>(
    `/api/donate/status?token=${encodeURIComponent(token)}`,
  );
}

/**
 * 离开收银台时尽力通知服务端，让原设备的弹窗立即显示支付失败。
 * 使用 sendBeacon，保证页面跳转/关闭时请求也能发出。
 */
export function notifyDonationCancelled(token: string): void {
  // Pages 上无法通知服务端（POST 必 405）：静默跳过，不留垃圾请求。
  if (STATIC_API_PREFIX) return;
  const url = `/api/donate/cancel?token=${encodeURIComponent(token)}`;
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    navigator.sendBeacon(url);
    return;
  }
  void fetch(url, { method: 'POST', keepalive: true }).catch(() => {});
}
