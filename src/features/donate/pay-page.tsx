'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

import { IconCircleAlert, IconCircleCheck, IconLoader } from '@/components/icons';
import { DONATION_SUBJECT, DONATION_MAX_AMOUNT, DONATION_MIN_AMOUNT, SITE_NAME } from '@/config/site';
import { captureException, trackEvent } from '@/lib/umami';
import { cn } from '@/lib/utils';

import { trackDonationRevenue } from './analytics';
import { CHANNEL_META } from './channel-icons';
import { navigateTo } from './navigate';
import {
  createDonation,
  DonateError,
  fetchDonateConfig,
  fetchDonationIntent,
  queryDonation,
} from './client';
import type {
  CreateDonationResponse,
  DonateChannel,
  DonateConfig,
  DonationIntent,
  DonationStatusResponse,
  WechatJsapiPaymentParams,
} from './types';

const POLL_INTERVAL_MS = 3_000;
const MAX_POLL_ATTEMPTS = 200;
const CACHE_PREFIX = 'donate-checkout:';

type Phase = 'loading' | 'ready' | 'creating' | 'waiting' | 'paid' | 'refunded' | 'closed' | 'error';

interface BrowseEnv {
  isWechat: boolean;
  isAlipay: boolean;
}

interface CachedOrder {
  channel: DonateChannel;
  statusToken: string;
  payment?: WechatJsapiPaymentParams;
  redirectUrl?: string;
  codeUrl?: string;
}

function readCachedOrder(token: string): CachedOrder | null {
  try {
    const raw = sessionStorage.getItem(`${CACHE_PREFIX}${token}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedOrder;
    if (parsed.channel !== 'alipay' && parsed.channel !== 'wechat') return null;
    if (typeof parsed.statusToken !== 'string' || !parsed.statusToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedOrder(token: string, value: CachedOrder): void {
  try {
    sessionStorage.setItem(`${CACHE_PREFIX}${token}`, JSON.stringify(value));
  } catch {
    // 隐私模式下存储不可用，忽略即可
  }
}

function clearCachedOrder(token: string): void {
  try {
    sessionStorage.removeItem(`${CACHE_PREFIX}${token}`);
  } catch {
    // 同上
  }
}

function splitAmount(amount: number): { yuan: string; cents: string } {
  const [yuan = '0', cents = '00'] = amount.toFixed(2).split('.');
  return { yuan, cents };
}

function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/** 把支付异常转成可展示的文案；ORDER_EXISTS 等特殊码由调用方处理 */
function errorMessage(error: unknown): string {
  return error instanceof DonateError ? error.message : '发起支付失败，请稍后重试';
}

interface WeixinJsBridge {
  invoke(
    api: string,
    params: Record<string, string>,
    callback: (result: { err_msg?: string }) => void,
  ): void;
}

function getWeixinBridge(): WeixinJsBridge | null {
  return (window as unknown as { WeixinJSBridge?: WeixinJsBridge }).WeixinJSBridge ?? null;
}

/** 拉起微信内置浏览器收银台；bridge 尚未注入时等待 WeixinJSBridgeReady */
function invokeWechatPay(params: WechatJsapiPaymentParams): Promise<'ok' | 'cancel'> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout: number | undefined;

    function finish(action: () => void) {
      if (settled) return;
      settled = true;
      if (timeout !== undefined) window.clearTimeout(timeout);
      document.removeEventListener('WeixinJSBridgeReady', onReady);
      action();
    }

    function run(bridge: WeixinJsBridge) {
      bridge.invoke('getBrandWCPayRequest', { ...params }, (result) => {
        if (result.err_msg === 'get_brand_wcpay_request:ok') {
          finish(() => resolve('ok'));
        } else if (result.err_msg === 'get_brand_wcpay_request:cancel') {
          finish(() => resolve('cancel'));
        } else {
          finish(() => reject(new Error('微信支付未完成')));
        }
      });
    }

    function onReady() {
      const bridge = getWeixinBridge();
      if (bridge) {
        run(bridge);
      } else {
        finish(() => reject(new Error('微信支付环境不可用')));
      }
    }

    const bridge = getWeixinBridge();
    if (bridge) {
      run(bridge);
      return;
    }

    timeout = window.setTimeout(
      () => finish(() => reject(new Error('微信支付环境加载超时'))),
      8_000,
    );
    document.addEventListener('WeixinJSBridgeReady', onReady, { once: true });
  });
}

interface IPayPageProps {
  /** 收银台令牌（二维码内容） */
  token?: string;
  /** 渠道查单令牌（支付回跳时携带） */
  statusToken?: string;
  /** 由服务端 UA 识别的应用环境，避免水合后再探测 */
  browserEnv: BrowseEnv;
}

/** 默认渠道：在哪个 App 内就锁定哪个（未开通则不预选），其他环境按可用性预选 */
function defaultChannel(env: BrowseEnv, config: DonateConfig | null): DonateChannel | null {
  if (!config) return null;
  if (env.isWechat) return config.channels.wechat ? 'wechat' : null;
  if (env.isAlipay) return config.channels.alipay ? 'alipay' : null;
  if (config.channels.wechat) return 'wechat';
  if (config.channels.alipay) return 'alipay';
  return null;
}

export const PayPage: React.FC<IPayPageProps> = ({ token, statusToken, browserEnv }) => {
  const [phase, setPhase] = useState<Phase>('loading');
  const [fatal, setFatal] = useState<string | null>(null);
  const [intent, setIntent] = useState<DonationIntent | null>(null);
  const [config, setConfig] = useState<DonateConfig | null>(null);
  /** 配置读取失败时由收银台兜底提示，弹窗不再拦截收款码生成 */
  const [configFailed, setConfigFailed] = useState(false);
  const [channelChoice, setChannelChoice] = useState<DonateChannel | null>(null);
  const [order, setOrder] = useState<CreateDonationResponse | null>(null);
  const [pollToken, setPollToken] = useState<string | null>(statusToken ?? null);
  const [statusInfo, setStatusInfo] = useState<DonationStatusResponse | null>(null);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [qrState, setQrState] = useState<{
    codeUrl: string;
    dataUrl: string;
    failed: boolean;
  } | null>(null);

  /* ------------------------------- 初始化收银台 ------------------------------ */

  // 渠道开关、意图信息与缓存订单一次性加载，避免多个 effect 之间的状态竞态
  useEffect(() => {
    let active = true;

    const load = async () => {
      let nextConfig: DonateConfig | null = null;
      try {
        nextConfig = await fetchDonateConfig();
      } catch {
        // 配置读取失败时按未开通处理，交给收银台展示重试入口
      }
      if (!active) return;
      setConfig(nextConfig ?? { channels: { alipay: false, wechat: false }, wechatJsapi: false });
      setConfigFailed(nextConfig === null);

      if (!token) {
        if (statusToken) {
          setPollToken(statusToken);
          setPhase('waiting');
        }
        return;
      }

      let nextIntent: DonationIntent | null = null;
      try {
        nextIntent = await fetchDonationIntent(token);
      } catch (error) {
        // 回跳确认时不依赖意图令牌：渠道令牌仍然有效即可查单
        if (!statusToken) {
          if (active) setFatal(errorMessage(error));
          return;
        }
      }
      if (!active) return;
      if (nextIntent) setIntent(nextIntent);

      if (statusToken) {
        setPollToken(statusToken);
        setPhase('waiting');
        return;
      }
      if (!nextIntent) return;

      const forcedChannel = browserEnv.isWechat ? 'wechat' : browserEnv.isAlipay ? 'alipay' : null;
      const cached = readCachedOrder(token);
      if (cached && (!forcedChannel || cached.channel === forcedChannel)) {
        setOrder({
          orderId: nextIntent.orderId,
          channel: cached.channel,
          statusToken: cached.statusToken,
          payment: cached.payment,
          redirectUrl: cached.redirectUrl,
          codeUrl: cached.codeUrl,
        });
        setChannelChoice(cached.channel);
        setPollToken(cached.statusToken);
        setPhase('waiting');
        return;
      }

      setPhase('ready');
    };

    void load();
    return () => {
      active = false;
    };
  }, [token, statusToken, browserEnv.isWechat, browserEnv.isAlipay]);

  // 支付码倒计时：仅在选择渠道的阶段走秒，等待支付时不必每秒重渲染
  useEffect(() => {
    if (!intent || (phase !== 'ready' && phase !== 'creating' && phase !== 'error')) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [intent, phase]);

  // 渠道二维码：桌面端收银台展示
  useEffect(() => {
    const codeUrl = order?.codeUrl;
    if (!codeUrl) return;

    let active = true;
    void import('@/vendor/qrcode/index.mjs')
      .then(({ toDataURL }) =>
        toDataURL(codeUrl, {
          margin: 1,
          width: 260,
          color: { dark: '#141414', light: '#ffffff' },
        }),
      )
      .then((url) => {
        if (active) setQrState({ codeUrl, dataUrl: url, failed: false });
      })
      .catch(() => {
        if (active) setQrState({ codeUrl, dataUrl: '', failed: true });
      });

    return () => {
      active = false;
    };
  }, [order]);

  // 轮询支付结果
  useEffect(() => {
    if (phase !== 'waiting' || !pollToken) return;

    let active = true;
    let attempts = 0;
    let timer: number | undefined;

    const schedule = () => {
      attempts += 1;
      if (attempts >= MAX_POLL_ATTEMPTS) {
        setPhase('error');
        setMessage('支付确认已超时，请返回站点重新发起打赏');
        return;
      }
      timer = window.setTimeout(check, POLL_INTERVAL_MS);
    };

    const check = async () => {
      if (document.hidden) {
        schedule();
        return;
      }
      try {
        const next = await queryDonation(pollToken);
        if (!active) return;
        setStatusInfo(next);
        if (next.status === 'paid') {
          if (token) clearCachedOrder(token);
          if (next.channel) {
            trackDonationRevenue({
              orderId: next.orderId,
              amount: next.amount,
              channel: next.channel,
            });
          }
          trackEvent('donate-result', { status: 'paid' });
          setPhase('paid');
          return;
        }
        if (next.status === 'refunded') {
          setPhase('refunded');
          return;
        }
        if (next.status === 'closed') {
          if (token) clearCachedOrder(token);
          trackEvent('donate-result', { status: 'closed' });
          setPhase('closed');
          return;
        }
        if (active) schedule();
      } catch (error) {
        if (!active) return;
        if (error instanceof DonateError && (error.status === 404 || error.code === 'INVALID_ORDER')) {
          setPhase('error');
          setMessage('支付确认已超时，请返回站点重新发起打赏');
          return;
        }
        if (active) schedule();
      }
    };

    void check();

    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [phase, pollToken, token]);

  /* --------------------------------- 行为 --------------------------------- */

  const invokePayment = async (payment: WechatJsapiPaymentParams) => {
    try {
      const outcome = await invokeWechatPay(payment);
      if (outcome === 'cancel') {
        setMessage('已取消支付，可点击下方按钮继续完成支付');
      }
    } catch (error) {
      captureException(error, { feature: 'donate-pay-jsapi' });
      setMessage('微信支付未能拉起，请点击下方按钮重试');
    }
  };

  const startPayment = async (targetChannel?: DonateChannel) => {
    const pick = targetChannel ?? channel;
    if (!intent || !pick || phase === 'creating' || phase === 'waiting' || phase === 'paid') return;
    if (!config?.channels[pick]) {
      setMessage('该支付渠道尚未开通，请选择其他方式');
      return;
    }
    if (browserEnv.isWechat && pick !== 'wechat') {
      setMessage('微信内仅支持微信支付');
      return;
    }
    if (browserEnv.isAlipay && pick !== 'alipay') {
      setMessage('支付宝内仅支持支付宝支付');
      return;
    }
    if (browserEnv.isWechat && pick === 'wechat' && !config.wechatJsapi) {
      setMessage('微信内置浏览器暂不支持直接支付，请点击右上角「···」选择在浏览器打开');
      return;
    }

    const cached = readCachedOrder(intent.token);
    if (cached && cached.channel === pick) {
      setChannelChoice(pick);
      setOrder({
        orderId: intent.orderId,
        channel: pick,
        statusToken: cached.statusToken,
        payment: cached.payment,
        redirectUrl: cached.redirectUrl,
        codeUrl: cached.codeUrl,
      });
      setPollToken(cached.statusToken);
      setMessage('');
      setPhase('waiting');
      trackEvent('donate-create', { channel: pick, mode: 'resume' });
      if (cached.payment) void invokePayment(cached.payment);
      else if (cached.redirectUrl) navigateTo(cached.redirectUrl);
      return;
    }

    setPhase('creating');
    setMessage('');
    try {
      const result = await createDonation({ token: intent.token, channel: pick });
      writeCachedOrder(intent.token, {
        channel: pick,
        statusToken: result.statusToken,
        payment: result.payment,
        redirectUrl: result.redirectUrl,
        codeUrl: result.codeUrl,
      });
      setChannelChoice(pick);
      setOrder(result);
      setPollToken(result.statusToken);
      trackEvent('donate-create', {
        channel: pick,
        mode: result.payment ? 'jsapi' : result.codeUrl ? 'native' : 'redirect',
      });

      if (result.payment) {
        setPhase('waiting');
        await invokePayment(result.payment);
        return;
      }
      if (result.redirectUrl) {
        setPhase('waiting');
        navigateTo(result.redirectUrl);
        return;
      }
      if (result.codeUrl) {
        setPhase('waiting');
        return;
      }
      setPhase('error');
      setMessage('支付信息缺失，请返回站点重新发起');
    } catch (error) {
      if (error instanceof DonateError && error.code === 'WECHAT_OAUTH_REQUIRED') {
        const redirect = `/pay?t=${encodeURIComponent(intent.token)}`;
        navigateTo(`/api/donate/wechat/oauth?redirect=${encodeURIComponent(redirect)}`);
        return;
      }
      if (error instanceof DonateError && error.code === 'ORDER_EXISTS') {
        // 同一意图的支付单已存在：直接用聚合令牌确认状态
        setPollToken(intent.token);
        setMessage(error.message);
        setPhase('waiting');
        return;
      }
      captureException(error, { feature: 'donate-pay-create' });
      setMessage(errorMessage(error));
      setPhase('error');
    }
  };

  const resumePayment = () => {
    if (order?.payment) {
      setMessage('');
      void invokePayment(order.payment);
      return;
    }
    if (order?.redirectUrl) {
      navigateTo(order.redirectUrl);
      return;
    }
    if (phase === 'error' || phase === 'closed') {
      setMessage('');
      void startPayment();
    }
  };

  /* --------------------------------- 展示 --------------------------------- */

  const channel = channelChoice ?? defaultChannel(browserEnv, config);
  const amount = intent?.amount ?? statusInfo?.amount ?? null;
  const displayChannel = channel ?? statusInfo?.channel ?? order?.channel ?? null;
  const remainingMs = intent ? intent.expiresAt - now : null;
  const expired = phase === 'ready' && remainingMs !== null && remainingMs <= 0;
  const busy = phase === 'creating';
  const qrDataUrl = qrState && order?.codeUrl === qrState.codeUrl ? qrState.dataUrl : '';
  const qrFailed = qrState && order?.codeUrl === qrState.codeUrl ? qrState.failed : false;
  const canResume = Boolean(order?.payment || order?.redirectUrl);

  if (!token && !statusToken) {
    return (
      <ResultScreen
        tone="error"
        title="无法打开收银台"
        message="缺少支付信息，请返回站点重新发起打赏"
      />
    );
  }

  if (fatal) {
    return <ResultScreen tone="error" title="无法打开收银台" message={fatal} />;
  }

  if (phase === 'paid') {
    return (
      <ResultScreen
        tone="success"
        title="支付成功"
        message="感谢你的支持，打赏将用于站点与服务器维护"
        amount={amount}
        channelLabel={displayChannel ? CHANNEL_META[displayChannel].label : undefined}
      />
    );
  }

  if (phase === 'refunded') {
    return <ResultScreen tone="warning" title="该笔打赏已退款" message="款项已原路退回" amount={amount} />;
  }

  if (phase === 'closed') {
    return (
      <ResultScreen
        tone="warning"
        title="订单已关闭"
        message="本次支付未完成，请返回站点重新发起"
        amount={amount}
      />
    );
  }

  if (phase === 'error' && !intent) {
    return <ResultScreen tone="error" title="支付失败" message={message} />;
  }

  if (phase === 'loading') {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-[#8a8f99]">
          <IconLoader className="size-7 animate-spin" />
          <p className="text-[13px]">正在加载收银台…</p>
        </div>
      </Shell>
    );
  }

  // 支付回跳时意图令牌可能已过期或缺失：只凭渠道令牌确认结果
  if (!intent) {
    const settledAmount = amount === null ? null : splitAmount(amount);
    return (
      <Shell>
        <PageHeader />
        <section className="overflow-hidden rounded-[18px] bg-white shadow-[0_12px_36px_-24px_rgba(15,23,42,0.35)]">
          <div className="border-b border-black/[0.05] px-5 py-6 text-center">
            <p className="text-[13px] text-[#8a8f99]">收款方</p>
            <p className="mt-1 text-[15px] font-semibold text-[#20242c]">{SITE_NAME}</p>
            {settledAmount && (
              <p className="mt-4 text-[32px] font-bold tracking-tight text-[#15181e]">
                ¥{settledAmount.yuan}.{settledAmount.cents}
              </p>
            )}
          </div>
          <div className="flex flex-col items-center gap-3 px-5 py-8 text-center">
            <IconLoader className="size-7 animate-spin text-[#ff6a00]" />
            <p className="text-[14px] font-medium text-[#303540]">正在确认支付结果…</p>
            <p className="text-[12px] text-[#9aa0aa]">支付完成后本页会自动更新</p>
            {message && (
              <p className="rounded-xl bg-[#fff7e8] px-4 py-3 text-[13px] text-[#ad6800]">
                {message}
              </p>
            )}
          </div>
        </section>
        <Link
          href="/"
          className="mt-5 block text-center text-[13px] text-[#8a8f99] underline-offset-4 hover:underline"
        >
          返回首页
        </Link>
      </Shell>
    );
  }

  const amountParts = amount === null ? null : splitAmount(amount);
  const channelConfigured = channel === null ? false : Boolean(config?.channels[channel]);
  const noChannelConfigured =
    config !== null && !config.channels.wechat && !config.channels.alipay;
  const showChannels = phase === 'ready' || phase === 'creating' || phase === 'error';

  return (
    <Shell>
      <PageHeader />

      <section className="overflow-hidden rounded-[18px] bg-white shadow-[0_12px_36px_-24px_rgba(15,23,42,0.35)]">
        <div className="border-b border-black/[0.05] px-5 pb-5 pt-6">
          <p className="text-[13px] text-[#8a8f99]">收款方</p>
          <p className="mt-1 text-[15px] font-semibold text-[#20242c]">{SITE_NAME}</p>
          <div className="mt-6 flex items-baseline gap-1 text-[#15181e]">
            <span className="text-[22px] font-semibold">¥</span>
            {amountParts ? (
              <>
                <span className="text-[44px] font-bold leading-none tracking-tight">
                  {amountParts.yuan}
                </span>
                <span className="text-[22px] font-semibold">.{amountParts.cents}</span>
              </>
            ) : (
              <span className="text-[44px] font-bold leading-none">--</span>
            )}
          </div>
          {remainingMs !== null && phase !== 'waiting' && !expired && (
            <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#fff6ec] px-2.5 py-1 text-[12px] text-[#c96a00]">
              剩余支付时间 {formatCountdown(remainingMs)}
            </p>
          )}
          {expired && (
            <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#fff1f0] px-2.5 py-1 text-[12px] text-[#d4380d]">
              支付码已过期，请返回站点重新获取
            </p>
          )}
        </div>

        <div className="space-y-2.5 px-5 py-4 text-[13px]">
          <div className="flex items-center justify-between">
            <span className="text-[#8a8f99]">商品</span>
            <span className="text-[#3a3f49]">{DONATION_SUBJECT}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#8a8f99]">订单号</span>
            <span className="font-mono text-[12px] text-[#5c616b]">{intent.orderId}</span>
          </div>
          {displayChannel && (
            <div className="flex items-center justify-between">
              <span className="text-[#8a8f99]">支付方式</span>
              <span className="text-[#3a3f49]">{CHANNEL_META[displayChannel].label}</span>
            </div>
          )}
        </div>
      </section>

      {showChannels && (configFailed || noChannelConfigured) && (
        <section className="mt-3 rounded-[18px] bg-white px-5 py-7 text-center shadow-[0_12px_36px_-24px_rgba(15,23,42,0.25)]">
          <IconCircleAlert
            className={cn('mx-auto size-8', configFailed ? 'text-[#d4380d]' : 'text-[#d48806]')}
          />
          <p className="mt-3 text-[15px] font-semibold text-[#20242c]">
            {configFailed ? '支付渠道读取失败' : '打赏渠道暂未开通'}
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#9aa0aa]">
            {configFailed
              ? '暂时无法确认已开通的支付方式，请重新加载页面'
              : '站长完成商户配置后即可使用，感谢你的支持'}
          </p>
          {configFailed ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff7d00] to-[#ff5000] py-3 text-[15px] font-semibold text-white shadow-[0_16px_32px_-16px_rgba(255,80,0,0.7)]"
            >
              重新加载
            </button>
          ) : null}
          <Link
            href="/"
            className={cn(
              'block w-full rounded-full py-3 text-center text-[14px]',
              configFailed
                ? 'mt-2 border border-black/10 text-[#5c616b]'
                : 'mt-5 bg-[#20242c] font-medium text-white',
            )}
          >
            返回首页
          </Link>
        </section>
      )}

      {showChannels && !configFailed && !noChannelConfigured && (
        <>
          <section className="mt-3 overflow-hidden rounded-[18px] bg-white shadow-[0_12px_36px_-24px_rgba(15,23,42,0.25)]">
            <p className="px-5 pt-4 text-[13px] text-[#8a8f99]">支付方式</p>
            <div className="mt-1 divide-y divide-black/[0.05]">
              {(['wechat', 'alipay'] as const).map((id) => {
                const meta = CHANNEL_META[id];
                const Icon = meta.icon;
                const available = config?.channels[id] ?? false;
                const blockedByEnv =
                  (browserEnv.isWechat && id !== 'wechat') ||
                  (browserEnv.isAlipay && id !== 'alipay') ||
                  (browserEnv.isWechat && id === 'wechat' && !(config?.wechatJsapi ?? false));
                const disabled = blockedByEnv || !available || busy;
                const selected = channel === id;
                const hint = !available
                  ? '暂未开通'
                  : blockedByEnv
                    ? browserEnv.isWechat && id === 'wechat'
                      ? '请点击右上角在浏览器打开'
                      : '当前应用内不可用'
                    : id === 'wechat' && browserEnv.isWechat
                      ? '微信安全支付'
                      : id === 'alipay' && browserEnv.isAlipay
                        ? '支付宝安全支付'
                        : '推荐使用';

                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => {
                      setChannelChoice(id);
                      setMessage('');
                      setPhase('ready');
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 px-5 py-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                      selected && !disabled ? 'bg-[#f7faff]' : 'active:bg-black/[0.02]',
                    )}
                  >
                    <Icon className="size-8 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-[#20242c]">
                        {meta.label}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-[#9aa0aa]">{hint}</span>
                    </span>
                    <span
                      className={cn(
                        'flex size-5 items-center justify-center rounded-full border transition-colors',
                        selected && !disabled
                          ? 'border-[#ff6a00] bg-[#ff6a00]'
                          : 'border-[#d5d9e0] bg-white',
                      )}
                    >
                      {selected && !disabled && (
                        <svg viewBox="0 0 24 24" className="size-3 text-white" fill="none" stroke="currentColor" strokeWidth="3.5">
                          <path d="m5 12 4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {message && (
            <p role="alert" className="mt-3 rounded-xl bg-[#fff1f0] px-4 py-3 text-[13px] text-[#cf3b2c]">
              {message}
            </p>
          )}

          <div className="mt-auto pt-6">
            <button
              type="button"
              disabled={!channel || !channelConfigured || busy || expired}
              onClick={() => void startPayment()}
              className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff7d00] to-[#ff5000] py-3.5 text-[17px] font-semibold text-white shadow-[0_16px_32px_-16px_rgba(255,80,0,0.7)] transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (
                <span className="inline-flex items-center gap-2">
                  <IconLoader className="size-5 animate-spin" />
                  正在创建支付单…
                </span>
              ) : amountParts ? (
                `确认支付 ¥${amountParts.yuan}.${amountParts.cents}`
              ) : (
                '确认支付'
              )}
            </button>
            <p className="mt-3 text-center text-[12px] leading-relaxed text-[#a2a7b0]">
              支付由微信支付 / 支付宝官方收银台完成
              <br />
              本页面仅用于打赏支持（{DONATION_MIN_AMOUNT}–{DONATION_MAX_AMOUNT} 元）
            </p>
          </div>
        </>
      )}

      {phase === 'waiting' && (
        <section className="mt-3 rounded-[18px] bg-white px-5 py-6 shadow-[0_12px_36px_-24px_rgba(15,23,42,0.25)]">
          {order?.codeUrl ? (
            <div className="flex flex-col items-center gap-3">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`${displayChannel ? CHANNEL_META[displayChannel].label : '支付'}二维码`}
                  width={260}
                  height={260}
                  className="size-52 rounded-xl border border-black/5 bg-white p-1.5"
                />
              ) : qrFailed ? (
                <div className="flex size-52 flex-col items-center justify-center gap-2 rounded-xl bg-[#f5f6f8] px-4 text-center">
                  <IconCircleAlert className="size-6 text-[#d4380d]" />
                  <span className="text-[12px] text-[#8a8f99]">二维码生成失败，请返回重试</span>
                </div>
              ) : (
                <div className="flex size-52 items-center justify-center rounded-xl bg-[#f5f6f8]">
                  <IconLoader className="size-6 animate-spin text-[#9aa0aa]" />
                </div>
              )}
              <p className="text-center text-[13px] text-[#5c616b]">
                请使用
                {displayChannel ? CHANNEL_META[displayChannel].label : '微信或支付宝'}
                扫描二维码完成支付
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-2 text-center">
              <IconLoader className="size-7 animate-spin text-[#ff6a00]" />
              <p className="text-[14px] font-medium text-[#303540]">
                {order?.redirectUrl ? '正在前往支付应用…' : '正在确认支付结果…'}
              </p>
              <p className="text-[12px] text-[#9aa0aa]">支付完成后本页会自动更新</p>
            </div>
          )}

          {message && (
            <p role="alert" className="mt-4 rounded-xl bg-[#fff7e8] px-4 py-3 text-[13px] text-[#ad6800]">
              {message}
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {canResume && (
              <button
                type="button"
                onClick={resumePayment}
                className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff7d00] to-[#ff5000] py-3 text-[15px] font-semibold text-white shadow-[0_16px_32px_-16px_rgba(255,80,0,0.7)]"
              >
                {order?.redirectUrl ? '继续完成支付' : '重新拉起支付'}
              </button>
            )}
            {phase === 'waiting' && !canResume && !order?.codeUrl && (
              <p className="text-center text-[12px] text-[#a2a7b0]">请稍候，无需重复操作</p>
            )}
          </div>
        </section>
      )}

      {phase === 'error' && intent && (
        <section className="mt-3 rounded-[18px] bg-white px-5 py-6 shadow-[0_12px_36px_-24px_rgba(15,23,42,0.25)]">
          <div className="flex flex-col items-center gap-3 text-center">
            <IconCircleAlert className="size-8 text-[#d4380d]" />
            <p className="text-[14px] text-[#303540]">{message || '支付未完成'}</p>
          </div>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={resumePayment}
              className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff7d00] to-[#ff5000] py-3 text-[15px] font-semibold text-white"
            >
              重试
            </button>
            <Link
              href="/"
              className="w-full rounded-full border border-black/10 py-3 text-center text-[15px] text-[#5c616b]"
            >
              返回首页
            </Link>
          </div>
        </section>
      )}
    </Shell>
  );
};

const PageHeader: React.FC = () => (
  <header className="flex items-center justify-between pb-4 pt-2">
    <Link
      href="/"
      className="flex size-8 items-center justify-center rounded-full bg-white text-[#5c616b] shadow-sm"
      aria-label="返回首页"
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M15 5 8 12l7 7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
    <span className="text-[15px] font-medium text-[#303540]">收银台</span>
    <span className="size-8" />
  </header>
);

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-[100dvh] w-full bg-[#f2f3f5] text-[#20242c]">
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col px-4 pb-[calc(var(--safe-bottom)+20px)] pt-[calc(var(--safe-top)+8px)]">
      {children}
    </div>
  </div>
);

interface ResultScreenProps {
  tone: 'success' | 'warning' | 'error';
  title: string;
  message: string;
  amount?: number | null;
  channelLabel?: string;
}

const ResultScreen: React.FC<ResultScreenProps> = ({
  tone,
  title,
  message,
  amount,
  channelLabel,
}) => {
  const amountParts = typeof amount === 'number' ? splitAmount(amount) : null;
  return (
    <Shell>
      <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
        <div
          className={cn(
            'flex size-16 items-center justify-center rounded-full',
            tone === 'success' ? 'bg-[#e9f9ef] text-[#0aa653]' : 'bg-[#fff1f0] text-[#d4380d]',
          )}
        >
          {tone === 'success' ? (
            <IconCircleCheck className="size-9" />
          ) : (
            <IconCircleAlert className="size-9" />
          )}
        </div>
        <h1 className="mt-4 text-[20px] font-semibold text-[#20242c]">{title}</h1>
        <p className="mt-2 max-w-[280px] text-[13px] leading-relaxed text-[#8a8f99]">{message}</p>
        {amountParts && (
          <p className="mt-5 text-[32px] font-bold tracking-tight text-[#15181e]">
            ¥{amountParts.yuan}.{amountParts.cents}
          </p>
        )}
        {channelLabel && <p className="mt-1 text-[12px] text-[#9aa0aa]">{channelLabel}</p>}
        <Link
          href="/"
          className="mt-8 rounded-full bg-[#20242c] px-8 py-3 text-[15px] font-medium text-white"
        >
          返回首页
        </Link>
        <p className="mt-4 text-[12px] text-[#b3b7bf]">{SITE_NAME}</p>
      </div>
    </Shell>
  );
};
