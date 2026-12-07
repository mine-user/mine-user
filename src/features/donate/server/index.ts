import { randomBytes } from 'node:crypto';

import {
  getAlipayEnv,
  getWechatOAuthEnv,
  getWechatPayEnv,
  isAlipayEnvSet,
  isWechatPayEnvSet,
} from '@/config/env';
import { logger } from '@/lib/logger';
import { DONATION_SUBJECT, SITE_URL } from '@/config/site';
import type {
  CreateDonationRequest,
  CreateDonationResponse,
  DonateChannel,
  DonateChannelConfig,
  DonationIntent,
  DonationStatus,
  DonationStatusResponse,
} from '../types';
import {
  AlipayError,
  createAlipayPrecreateOrder,
  createAlipayWapUrl,
  queryAlipayOrder,
} from './alipay';
import { isDonationCancelled } from './cancel';
import { createOrderToken, isOrderTokenConfigured, ORDER_TOKEN_TTL_SECONDS, verifyOrderToken } from './token';
import {
  createWechatH5Order,
  createWechatJsapiOrder,
  createWechatNativeOrder,
  queryWechatOrder,
  WechatPayError,
} from './wechat';

type DonationErrorCode =
  | 'GATEWAY_NOT_CONFIGURED'
  | 'GATEWAY_FAILED'
  | 'INVALID_ORDER'
  | 'ORDER_EXISTS'
  | 'WECHAT_OAUTH_REQUIRED';

export class DonationGatewayError extends Error {
  constructor(
    public readonly code: DonationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DonationGatewayError';
  }
}

const isDonateChannelConfigured = (channel: DonateChannel): boolean => {
  if (channel === 'alipay') return isAlipayEnvSet();
  return isWechatPayEnvSet();
};

export const getDonateChannelConfig = (): DonateChannelConfig => ({
  alipay: isDonateChannelConfigured('alipay'),
  wechat: isDonateChannelConfigured('wechat'),
});

/** 微信内置浏览器走 JSAPI 还需要公众号 AppSecret */
export const isWechatJsapiConfigured = (): boolean =>
  isDonateChannelConfigured('wechat') && Boolean(getWechatOAuthEnv());

/** 微信支付要求 out_trade_no 为 6–32 位字母、数字或 _-|* */
function createOrderId(): string {
  return `D${Date.now().toString(36).toUpperCase()}${randomBytes(6).toString('hex').toUpperCase()}`;
}

/**
 * 平台订单号：在收银台订单号后追加渠道后缀。
 * 同一个聚合二维码被不同 App 扫到时会各自下单，后缀保证两侧订单号不冲突；
 * 收银台查单也能据此由意图令牌还原出两个渠道的订单号。
 */
function toPlatformOrderId(orderId: string, channel: DonateChannel): string {
  return `${orderId}${channel === 'alipay' ? 'A' : 'W'}`;
}

const MOBILE_USER_AGENT = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i;
const WECHAT_USER_AGENT = /MicroMessenger/i;

/* ---------------------------------- 收银台 --------------------------------- */

/** 创建聚合下单意图：只签名金额，不预先绑定渠道 */
export function createDonationIntent(input: { amount: number }): DonationIntent {
  const orderId = createOrderId();
  const amountFen = Math.round(input.amount * 100);
  const token = createOrderToken({ orderId, amountFen });

  return {
    orderId,
    amount: input.amount,
    token,
    expiresAt: Date.now() + ORDER_TOKEN_TTL_SECONDS * 1000,
  };
}

/** 收银台页面读取意图信息（只校验签名，不访问网关） */
export function readDonationIntent(token: string): DonationIntent {
  const payload = verifyOrderToken(token);
  if (!payload || payload.channel) {
    throw new DonationGatewayError('INVALID_ORDER', '支付码无效或已过期');
  }

  return {
    orderId: payload.orderId,
    amount: payload.amountFen / 100,
    token,
    expiresAt: payload.expiresAt * 1000,
  };
}

/* --------------------------------- 渠道下单 --------------------------------- */

interface CreateDonationOptions {
  /** 请求 UA，用于决定 JSAPI / H5 / 扫码，以及支付宝扫码还是手机网站支付 */
  userAgent: string;
  /** 微信内支付需要的 openid，由授权 Cookie 解析而来 */
  openid?: string;
  /** 微信 H5 下单需要的客户端 IP */
  payerIp?: string;
}

export async function createDonation(
  input: CreateDonationRequest,
  options: CreateDonationOptions,
): Promise<CreateDonationResponse> {
  if (!isOrderTokenConfigured()) {
    throw new DonationGatewayError('GATEWAY_NOT_CONFIGURED', '打赏服务尚未配置');
  }

  // 只接受收银台意图令牌：渠道绑定后的令牌不能再用来重复下单
  const payload = verifyOrderToken(input.token);
  if (!payload || payload.channel) {
    throw new DonationGatewayError('INVALID_ORDER', '支付码无效或已过期');
  }
  if (isDonationCancelled(payload.orderId)) {
    throw new DonationGatewayError('INVALID_ORDER', '支付码已失效，请重新生成');
  }

  const channel = input.channel;
  if (!isDonateChannelConfigured(channel)) {
    throw new DonationGatewayError('GATEWAY_NOT_CONFIGURED', '该支付渠道尚未配置');
  }

  const isWechatBrowser = WECHAT_USER_AGENT.test(options.userAgent);
  const isMobile = MOBILE_USER_AGENT.test(options.userAgent);

  if (channel === 'wechat' && isWechatBrowser) {
    if (!isWechatJsapiConfigured()) {
      throw new DonationGatewayError(
        'GATEWAY_NOT_CONFIGURED',
        '微信内置浏览器暂不支持直接支付，请点击右上角「···」选择在浏览器打开',
      );
    }
    if (!options.openid) {
      throw new DonationGatewayError('WECHAT_OAUTH_REQUIRED', '请先完成微信授权');
    }
  }

  // 订单信息由签名令牌携带，不再落库
  const orderId = toPlatformOrderId(payload.orderId, channel);
  const statusToken = createOrderToken({
    orderId,
    channel,
    amountFen: payload.amountFen,
  });
  const intentQuery = `t=${encodeURIComponent(input.token)}`;
  const returnUrl = `${SITE_URL}/pay?${intentQuery}&s=${encodeURIComponent(statusToken)}`;

  try {
    if (channel === 'alipay') {
      const alipayEnv = getAlipayEnv(`${SITE_URL}/api/donate/notify/alipay`);
      if (!alipayEnv) throw new DonationGatewayError('GATEWAY_NOT_CONFIGURED', '支付宝尚未配置');
      const notifyUrl = alipayEnv.notifyUrl;

      if (isMobile) {
        const redirectUrl = createAlipayWapUrl({
          orderId,
          amountFen: payload.amountFen,
          description: DONATION_SUBJECT,
          notifyUrl,
          returnUrl,
          quitUrl: `${SITE_URL}/pay?${intentQuery}`,
        });
        return { orderId, channel: 'alipay', redirectUrl, statusToken };
      }

      const codeUrl = await createAlipayPrecreateOrder({
        orderId,
        amountFen: payload.amountFen,
        description: DONATION_SUBJECT,
        notifyUrl,
      });
      return { orderId, channel: 'alipay', codeUrl, statusToken };
    }

    const wechatEnv = getWechatPayEnv(`${SITE_URL}/api/donate/notify/wechat`);
    if (!wechatEnv) throw new DonationGatewayError('GATEWAY_NOT_CONFIGURED', '微信支付尚未配置');
    const notifyUrl = wechatEnv.notifyUrl;

    if (isWechatBrowser) {
      const payment = await createWechatJsapiOrder({
        orderId,
        amountFen: payload.amountFen,
        description: DONATION_SUBJECT,
        notifyUrl,
        openid: options.openid!, // 上方已校验非空
      });
      return { orderId, channel: 'wechat', payment, statusToken };
    }

    // 微信外手机浏览器用 H5，桌面端用扫码
    if (isMobile) {
      const h5Url = await createWechatH5Order({
        orderId,
        amountFen: payload.amountFen,
        description: DONATION_SUBJECT,
        notifyUrl,
        payerIp: options.payerIp || '127.0.0.1',
      });
      // 支付完成后跳回收银台，由前端携带令牌查询订单
      const redirect = new URL(h5Url);
      redirect.searchParams.set('redirect_url', returnUrl);
      return {
        orderId,
        channel: 'wechat',
        redirectUrl: redirect.toString(),
        statusToken,
      };
    }

    const codeUrl = await createWechatNativeOrder({
      orderId,
      amountFen: payload.amountFen,
      description: DONATION_SUBJECT,
      notifyUrl,
    });

    return { orderId, channel: 'wechat', codeUrl, statusToken };
  } catch (error) {
    logger.error('[donate] 下单失败', error);
    // 同一个意图在微信侧重复下单：不重建，交给前端轮询既有订单状态
    if (
      error instanceof WechatPayError &&
      (error.code === 'OUT_TRADE_NO_USED' || error.code === 'ORDERPAID')
    ) {
      throw new DonationGatewayError('ORDER_EXISTS', '该支付单已创建，正在确认支付结果');
    }
    if (error instanceof WechatPayError || error instanceof AlipayError) {
      // 透传网关返回的具体原因（不含敏感信息），便于定位配置/权限问题
      throw new DonationGatewayError('GATEWAY_FAILED', error.message || '下单失败，请稍后重试');
    }
    throw error;
  }
}

/* ---------------------------------- 查单 ---------------------------------- */

/** 网关明确返回「订单不存在」：该渠道还没有下过单，聚合查单时视为未创建 */
function isOrderMissing(error: unknown): boolean {
  if (error instanceof WechatPayError) return error.code === 'ORDER_NOT_EXIST';
  if (error instanceof AlipayError) return error.code === 'ACQ.TRADE_NOT_EXIST';
  return false;
}

interface ChannelState {
  channel: DonateChannel;
  status: DonationStatus;
  amountFen?: number;
}

const STATUS_PRIORITY: Record<DonationStatus, number> = {
  paid: 4,
  refunded: 3,
  closed: 2,
  failed: 1,
  pending: 0,
};

function pickChannelState(states: ChannelState[]): ChannelState {
  return states.reduce((best, current) =>
    STATUS_PRIORITY[current.status] > STATUS_PRIORITY[best.status] ? current : best,
  );
}

async function queryChannelState(channel: DonateChannel, orderId: string): Promise<ChannelState> {
  if (channel === 'alipay') {
    const result = await queryAlipayOrder(orderId);
    return { channel, status: result.status, amountFen: result.amountFen };
  }
  const result = await queryWechatOrder(orderId);
  return { channel, status: result.status, amountFen: result.amountFen };
}

function assertAmount(expectedFen: number, state: ChannelState): void {
  if (state.amountFen === undefined) return;
  if (state.amountFen === expectedFen) return;

  logger.error('[donate] 金额不匹配', {
    channel: state.channel,
    expected: expectedFen,
    actual: state.amountFen,
  });
  throw new DonationGatewayError('INVALID_ORDER', '订单金额异常');
}

export async function queryDonation(token: string): Promise<DonationStatusResponse> {
  const payload = verifyOrderToken(token);
  if (!payload) throw new DonationGatewayError('INVALID_ORDER', '订单不存在或已过期');

  // 渠道绑定令牌：直接查该渠道的平台订单
  if (payload.channel) {
    try {
      const state = await queryChannelState(payload.channel, payload.orderId);
      assertAmount(payload.amountFen, state);
      return {
        orderId: payload.orderId,
        channel: payload.channel,
        amount: payload.amountFen / 100,
        status: state.status,
      };
    } catch (error) {
      if (error instanceof DonationGatewayError) throw error;
      logger.error('[donate] 查单失败', error);
      throw new DonationGatewayError('GATEWAY_FAILED', '查询订单失败，请稍后重试');
    }
  }

  // 聚合意图：同一个订单号在微信、支付宝两侧各可能有一笔订单，取优先级最高的状态
  const cancelled = isDonationCancelled(payload.orderId);
  const channels: DonateChannel[] = [];
  if (isAlipayEnvSet()) channels.push('alipay');
  if (isWechatPayEnvSet()) channels.push('wechat');
  if (channels.length === 0) {
    // 占位收款码：没有可用渠道时不可能产生订单，付款人离开后直接判定失败
    return {
      orderId: payload.orderId,
      amount: payload.amountFen / 100,
      status: cancelled ? 'failed' : 'pending',
    };
  }

  const states: ChannelState[] = [];
  let lastError: unknown;

  for (const channel of channels) {
    try {
      const state = await queryChannelState(channel, toPlatformOrderId(payload.orderId, channel));
      assertAmount(payload.amountFen, state);
      states.push(state);
    } catch (error) {
      if (error instanceof DonationGatewayError) throw error;
      if (isOrderMissing(error)) continue;
      logger.warn('[donate] 聚合查单部分失败', error);
      lastError = error;
    }
  }

  if (states.length === 0) {
    if (lastError) {
      logger.error('[donate] 聚合查单失败', lastError);
      throw new DonationGatewayError('GATEWAY_FAILED', '查询订单失败，请稍后重试');
    }
    return {
      orderId: payload.orderId,
      amount: payload.amountFen / 100,
      status: cancelled ? 'failed' : 'pending',
    };
  }

  const picked = pickChannelState(states);
  return {
    orderId: payload.orderId,
    channel: picked.channel,
    amount: payload.amountFen / 100,
    // 已支付/退款/关闭仍以网关为准，只有仍挂起的订单才算付款人放弃
    status: cancelled && picked.status === 'pending' ? 'failed' : picked.status,
  };
}
