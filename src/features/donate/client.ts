import type { DonationIntent, DonationStatusResponse } from './types';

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

/**
 * 聚合支付（下单 → 渠道收银台 → 订单状态轮询）依赖商户密钥、网关签名与
 * 服务端订单状态；GitHub Pages 为纯静态托管，无法提供该服务 ——
 * 保留入口并在调用时抛出明确错误，而不是发出注定 404 的请求。
 *
 * 捐赠本身不受影响：捐赠弹窗的收款码由本地 qrcode 渲染（vendor/qrcode），
 * 扫码到主站/对应平台完成支付。
 */

export async function createDonationIntent(_amount: number): Promise<DonationIntent> {
  throw new DonateError('在线支付需要服务端支持，GitHub Pages 版暂不提供；可通过弹窗中的收款码扫码捐赠', 0, 'STATIC_HOST');
}

export async function queryDonation(_token: string): Promise<DonationStatusResponse> {
  throw new DonateError('订单状态查询需要服务端支持，GitHub Pages 版暂不提供', 0, 'STATIC_HOST');
}
