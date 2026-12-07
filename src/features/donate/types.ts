export type DonateChannel = 'alipay' | 'wechat';

export type DonateChannelConfig = Record<DonateChannel, boolean>;

export interface DonateConfig {
  channels: DonateChannelConfig;
  /** 微信内置浏览器是否可直接走 JSAPI 支付 */
  wechatJsapi: boolean;
}

/**
 * 聚合收银台的下单意图：只锁定金额，渠道由扫码者在收银台选择。
 * 令牌由服务端签名，二维码内容只携带它，不暴露金额以外的信息。
 */
export interface DonationIntent {
  orderId: string;
  /** 金额，单位为元 */
  amount: number;
  /** 收银台令牌，二维码、查单与回跳共用 */
  token: string;
  /** 令牌过期时间（毫秒时间戳） */
  expiresAt: number;
}

export interface CreateDonationRequest {
  /** 收银台令牌 */
  token: string;
  channel: DonateChannel;
}

/** 微信 JSAPI 拉起支付收银台所需的参数（WeixinJSBridge） */
export interface WechatJsapiPaymentParams {
  appId: string;
  timeStamp: string;
  nonceStr: string;
  package: string;
  signType: 'RSA';
  paySign: string;
}

export interface CreateDonationResponse {
  orderId: string;
  channel: DonateChannel;
  /** 扫码支付链接，前端据此渲染二维码；跳转式渠道可为空 */
  codeUrl?: string;
  /** 跳转式支付地址（支付宝手机网站支付、微信 H5） */
  redirectUrl?: string;
  /** 微信 JSAPI 支付参数，存在时前端直接拉起微信收银台 */
  payment?: WechatJsapiPaymentParams;
  /** 无状态查单令牌，携带渠道与平台订单号 */
  statusToken: string;
}

export type DonationStatus = 'pending' | 'paid' | 'refunded' | 'closed' | 'failed';

export interface DonationStatusResponse {
  orderId: string;
  /** 聚合意图尚未在任何渠道下单时为空 */
  channel?: DonateChannel;
  /** 金额，单位为元 */
  amount: number;
  status: DonationStatus;
}

export interface DonateErrorBody {
  error: {
    code: string;
    message: string;
  };
}
