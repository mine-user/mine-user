'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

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
  notifyDonationCancelled,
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

type Phase =
  | 'loading'
  | 'ready'
  | 'creating'
  | 'waiting'
  | 'paid'
  | 'refunded'
  | 'closed'
  | 'failed'
  | 'error';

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

/** 默认渠道：在哪个 App 内就锁定哪个（未开通则不预选），其他环境按可用性预选 */
function defaultChannel(env: BrowseEnv, config: DonateConfig | null): DonateChannel | null {
  if (!config) return null;
  if (env.isWechat) return config.channels.wechat ? 'wechat' : null;
  if (env.isAlipay) return config.channels.alipay ? 'alipay' : null;
  if (config.channels.wechat) return 'wechat';
  if (config.channels.alipay) return 'alipay';
  return null;
}

/**
 * 收银台组件：完全客户端自足。
 * 令牌从 URL 查询串读取（?t= 下单令牌 / ?s= 回跳查单令牌），UA 环境在客户端探测：
 * 页面壳得以静态化（GitHub Pages 托管 + CDN 缓存），服务端渲染（Vercel）下
 * useSearchParams 同样返回真实查询串，行为不变。
 */
export const PayPage: React.FC = () => {
  const searchParams = useSearchParams();
  const token = searchParams.get('t') ?? undefined;
  const statusToken = searchParams.get('s') ?? undefined;

  // UA 环境改为客户端探测：静态导出构建期没有请求头。
  // ref 供初始化 effect 同步读取（避免 state 更新触发初始化 effect 重跑），
  // state 供渲染层（渠道过滤、JSAPI 提示）响应式使用。
  const [browserEnv, setBrowserEnv] = useState<BrowseEnv>({ isWechat: false, isAlipay: false });
  const browserEnvRef = useRef<BrowseEnv>(browserEnv);
  useEffect(() => {
    const ua = navigator.userAgent;
    const env: BrowseEnv = {
      isWechat: /MicroMessenger/i.test(ua),
      isAlipay: /AlipayClient/i.test(ua),
    };
    browserEnvRef.current = env;
    setBrowserEnv(env);
  }, []);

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
  const phaseRef = useRef<Phase>(phase);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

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

      const forcedChannel = browserEnvRef.current.isWechat
        ? 'wechat'
        : browserEnvRef.current.isAlipay
          ? 'alipay'
          : null;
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
  }, [token, statusToken]);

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
        if (next.status === 'failed') {
          if (token) clearCachedOrder(token);
          trackEvent('donate-result', { status: 'failed' });
          setPhase('failed');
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

  // 付款人点击返回首页 / 返回按钮：通知服务端放弃本次意图，原设备的弹窗立即失败
  useEffect(() => {
    if (!token) return;

    const settled = () => {
      const current = phaseRef.current;
      return (
        current === 'paid' ||
        current === 'refunded' ||
        current === 'closed' ||
        current === 'failed'
      );
    };
    const cancel = () => {
      if (settled()) return;
      notifyDonationCancelled(token);
    };
    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('a[href="/"]')) cancel();
    };
    interface NavigateEventLike {
      navigationType?: string;
    }
    type NavigationLike = {
      addEventListener: (type: 'navigate', listener: (event: NavigateEventLike) => void) => void;
      removeEventListener: (
        type: 'navigate',
        listener: (event: NavigateEventLike) => void,
      ) => void;
    };
    const handleNavigate = (event: NavigateEventLike) => {
      if (event.navigationType === 'traverse') cancel();
    };
    const navigation = (window as typeof window & { navigation?: NavigationLike }).navigation;

    document.addEventListener('click', handleClick, true);
    // Navigation API 在路由卸载前触发，浏览器后退才能来得及上报
    navigation?.addEventListener('navigate', handleNavigate);
    // 不支持 Navigation API 的浏览器退回 popstate
    window.addEventListener('popstate', cancel, true);

    return () => {
      document.removeEventListener('click', handleClick, true);
      navigation?.removeEventListener('navigate', handleNavigate);
      window.removeEventListener('popstate', cancel, true);
    };
  }, [token]);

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

  if (phase === 'failed') {
    return (
      <ResultScreen
        tone="error"
        title="支付失败"
        message="已离开收银台，本次支付未完成，请返回站点重新发起"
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
        <PageHeader />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 pb-20">
          <span className="relative flex size-12 items-center justify-center">
            <span className="absolute inset-0 rounded-full border border-primary/20" />
            <IconLoader className="size-5 animate-spin text-primary" />
          </span>
          <p className="text-[12.5px] text-muted-foreground">正在加载收银台…</p>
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
        <div className="flex flex-1 items-center justify-center py-6">
          <section className="w-full overflow-hidden rounded-[24px] border border-border bg-card px-6 py-9 text-center shadow-[0_20px_55px_-34px_rgba(15,23,42,0.45)] dark:shadow-[0_28px_70px_-32px_rgba(0,0,0,0.95)]">
            <div className="relative mx-auto flex size-14 items-center justify-center">
              <span aria-hidden className="absolute inset-0 rounded-full bg-primary/25 blur-xl" />
              <span className="relative flex size-14 items-center justify-center rounded-full bg-primary/10 ring-1 ring-primary/25">
                <IconLoader className="size-6 animate-spin text-primary" />
              </span>
            </div>
            <p className="mt-5 text-[12px] text-muted-foreground">收款方</p>
            <p className="mt-1 text-[15px] font-semibold text-foreground">{SITE_NAME}</p>
            {settledAmount && (
              <p className="mt-4 text-[34px] font-bold tracking-tight text-foreground">
                ¥{settledAmount.yuan}.{settledAmount.cents}
              </p>
            )}
            <p className="mt-4 text-[14px] font-medium text-foreground/90">正在确认支付结果…</p>
            <p className="mt-1 text-[11.5px] text-muted-foreground">支付完成后本页会自动更新</p>
            {message && (
              <p className="mt-4 rounded-2xl bg-[#faad14]/10 px-4 py-3 text-[12.5px] leading-relaxed text-[#b26a00] dark:text-[#fbbf24]">
                {message}
              </p>
            )}
            <div className="mt-7">
              <Link
                href="/"
                className="block w-full rounded-full border border-border py-3 text-center text-[14px] text-muted-foreground"
              >
                返回首页
              </Link>
            </div>
          </section>
        </div>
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

      <section className="overflow-hidden rounded-[22px] border border-border bg-card shadow-[0_18px_50px_-32px_rgba(15,23,42,0.4)] dark:shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)]">
        <div className="px-5 pb-5 pt-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#ff9a1f] via-[#ff6a00] to-[#ff3f00] text-[17px] font-bold text-white shadow-[0_10px_24px_-12px_rgba(255,90,0,0.75)]">
              {SITE_NAME.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] tracking-[0.14em] text-muted-foreground">收款方</p>
              <p className="mt-0.5 truncate text-[15px] font-semibold text-foreground">{SITE_NAME}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[10.5px] text-muted-foreground">
              <span className="size-1.5 rounded-full bg-[#0aa653]" />
              官方渠道
            </span>
          </div>

          <div className="mt-7 flex items-end justify-between gap-3">
            <div className="flex items-baseline text-foreground">
              <span className="mr-1 text-[22px] font-semibold text-foreground/70">¥</span>
              {amountParts ? (
                <>
                  <span className="text-[46px] font-bold leading-none tracking-tight">
                    {amountParts.yuan}
                  </span>
                  <span className="text-[22px] font-semibold text-foreground/70">
                    .{amountParts.cents}
                  </span>
                </>
              ) : (
                <span className="text-[46px] font-bold leading-none">--</span>
              )}
            </div>
            <span className="pb-1.5 text-[11px] text-muted-foreground">打赏金额</span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {remainingMs !== null && phase !== 'waiting' && !expired && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.08] px-2.5 py-1 text-[11.5px] font-medium text-[#c96a00] dark:text-[#ffb066]">
                <ClockIcon className="size-3.5" />
                剩余 {formatCountdown(remainingMs)}
              </span>
            )}
            {expired && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-1 text-[11.5px] font-medium text-destructive">
                <IconCircleAlert className="size-3.5" />
                支付码已过期
              </span>
            )}
            <span className="text-[11px] text-muted-foreground/80">支付后自动确认</span>
          </div>
        </div>

        <div className="border-t border-border bg-muted/35 px-5 py-3.5">
          <dl className="space-y-2.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">商品</dt>
              <dd className="truncate text-foreground/80">{DONATION_SUBJECT}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">订单号</dt>
              <dd className="truncate font-mono text-[11.5px] text-muted-foreground">
                {intent.orderId}
              </dd>
            </div>
            {displayChannel && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">支付方式</dt>
                <dd className="text-foreground/80">{CHANNEL_META[displayChannel].label}</dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      {showChannels && (configFailed || noChannelConfigured) && (
        <section className="mt-3 rounded-[22px] border border-border bg-card px-5 py-7 text-center shadow-[0_16px_45px_-34px_rgba(15,23,42,0.4)] dark:shadow-[0_20px_55px_-30px_rgba(0,0,0,0.9)]">
          <span
            className={cn(
              'mx-auto flex size-12 items-center justify-center rounded-full',
              configFailed
                ? 'bg-destructive/10 text-destructive'
                : 'bg-[#faad14]/10 text-[#c47b00] dark:text-[#fbbf24]',
            )}
          >
            <IconCircleAlert className="size-6" />
          </span>
          <p className="mt-3 text-[15px] font-semibold text-foreground">
            {configFailed ? '支付渠道读取失败' : '打赏渠道暂未开通'}
          </p>
          <p className="mx-auto mt-1.5 max-w-[280px] text-[12px] leading-relaxed text-muted-foreground">
            {configFailed
              ? '暂时无法确认已开通的支付方式，请重新加载页面'
              : '站长完成商户配置后即可使用，感谢你的支持'}
          </p>
          <div className="mt-5 space-y-2">
            {configFailed && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff8a00] via-[#ff6a00] to-[#ff4d00] py-3 text-[14px] font-semibold text-white shadow-[0_16px_32px_-18px_rgba(255,80,0,0.6)] transition-transform active:scale-[0.99]"
              >
                重新加载
              </button>
            )}
            {configFailed ? (
              <Link
                href="/"
                className="block w-full rounded-full border border-border py-3 text-center text-[14px] text-muted-foreground"
              >
                返回首页
              </Link>
            ) : (
              <div className="overflow-hidden rounded-full bg-foreground">
                <Link
                  href="/"
                  className="block w-full py-3 text-center text-[14px] font-medium text-background"
                >
                  返回首页
                </Link>
              </div>
            )}
          </div>
        </section>
      )}

      {showChannels && !configFailed && !noChannelConfigured && (
        <>
          <section className="mt-3 overflow-hidden rounded-[22px] border border-border bg-card shadow-[0_16px_45px_-34px_rgba(15,23,42,0.4)] dark:shadow-[0_20px_55px_-30px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between px-5 pt-4">
              <p className="text-[12px] font-medium tracking-wide text-muted-foreground">支付方式</p>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground/70">
                <LockIcon className="size-3" />
                官方收银台
              </span>
            </div>
            <div className="mt-2 divide-y divide-border">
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
                    : id === 'wechat'
                      ? '微信官方渠道'
                      : '支付宝官方渠道';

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
                      'flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                      selected && !disabled ? 'bg-primary/[0.06]' : 'active:bg-muted/60',
                    )}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card shadow-sm">
                      <Icon className="size-7" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-foreground">
                        {meta.label}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{hint}</span>
                    </span>
                    <span
                      className={cn(
                        'flex size-5 items-center justify-center rounded-full border-2 transition-colors',
                        selected && !disabled
                          ? 'border-primary bg-primary'
                          : 'border-border bg-card',
                      )}
                    >
                      {selected && !disabled && (
                        <svg
                          viewBox="0 0 24 24"
                          className="size-3 text-white"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3.5"
                        >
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
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/15 bg-destructive/10 px-4 py-3 text-[12.5px] leading-relaxed text-destructive"
            >
              <IconCircleAlert className="mt-0.5 size-4 shrink-0" />
              {message}
            </p>
          )}

          <div className="mt-auto pt-5">
            <button
              type="button"
              disabled={!channel || !channelConfigured || busy || expired}
              onClick={() => void startPayment()}
              className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff8a00] via-[#ff6a00] to-[#ff4d00] py-4 text-[16px] font-semibold text-white shadow-[0_20px_40px_-18px_rgba(255,80,0,0.65)] transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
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
            <div className="mt-3 flex flex-col items-center gap-1 text-center text-[11px] leading-relaxed text-muted-foreground/80">
              <span className="inline-flex items-center gap-1">
                <LockIcon className="size-3" />
                支付由微信支付 / 支付宝官方完成
              </span>
              <span>
                本页面仅用于打赏支持（{DONATION_MIN_AMOUNT}–{DONATION_MAX_AMOUNT} 元）
              </span>
            </div>
          </div>
        </>
      )}

      {phase === 'waiting' && (
        <section className="mt-3 overflow-hidden rounded-[22px] border border-border bg-card px-5 py-6 shadow-[0_16px_45px_-34px_rgba(15,23,42,0.4)] dark:shadow-[0_20px_55px_-30px_rgba(0,0,0,0.9)]">
          {order?.codeUrl ? (
            <div className="flex flex-col items-center gap-3">
              {qrDataUrl ? (
                <div className="rounded-2xl border border-border bg-white p-2 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={`${displayChannel ? CHANNEL_META[displayChannel].label : '支付'}二维码`}
                    width={260}
                    height={260}
                    className="size-52 rounded-xl"
                  />
                </div>
              ) : qrFailed ? (
                <div className="flex size-52 flex-col items-center justify-center gap-2 rounded-2xl bg-muted px-4 text-center">
                  <IconCircleAlert className="size-6 text-destructive" />
                  <span className="text-[12px] text-muted-foreground">二维码生成失败，请返回重试</span>
                </div>
              ) : (
                <div className="flex size-52 items-center justify-center rounded-2xl bg-muted">
                  <IconLoader className="size-6 animate-spin text-muted-foreground" />
                </div>
              )}
              <p className="text-center text-[13px] text-muted-foreground">
                请使用
                <span className="font-medium text-foreground">
                  {displayChannel ? CHANNEL_META[displayChannel].label : '微信或支付宝'}
                </span>
                扫码完成支付
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-3 text-center">
              <span className="relative flex size-12 items-center justify-center">
                <span className="absolute inset-0 rounded-full border border-primary/20" />
                <IconLoader className="size-5 animate-spin text-primary" />
              </span>
              <p className="text-[14px] font-medium text-foreground/90">
                {order?.redirectUrl ? '正在前往支付应用…' : '正在确认支付结果…'}
              </p>
              <p className="text-[11.5px] text-muted-foreground">支付完成后本页会自动更新</p>
            </div>
          )}

          {message && (
            <p
              role="alert"
              className="mt-4 rounded-2xl bg-[#faad14]/10 px-4 py-3 text-[12.5px] leading-relaxed text-[#b26a00] dark:text-[#fbbf24]"
            >
              {message}
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {canResume && (
              <button
                type="button"
                onClick={resumePayment}
                className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff8a00] via-[#ff6a00] to-[#ff4d00] py-3 text-[15px] font-semibold text-white shadow-[0_16px_32px_-18px_rgba(255,80,0,0.6)] transition-transform active:scale-[0.99]"
              >
                {order?.redirectUrl ? '继续完成支付' : '重新拉起支付'}
              </button>
            )}
            {!canResume && !order?.codeUrl && (
              <p className="text-center text-[11px] text-muted-foreground/70">请稍候，无需重复操作</p>
            )}
          </div>
        </section>
      )}

      {phase === 'error' && intent && (
        <section className="mt-3 rounded-[22px] border border-border bg-card px-5 py-7 text-center shadow-[0_16px_45px_-34px_rgba(15,23,42,0.4)] dark:shadow-[0_20px_55px_-30px_rgba(0,0,0,0.9)]">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <IconCircleAlert className="size-6" />
          </span>
          <p className="mx-auto mt-3 max-w-[280px] text-[13px] leading-relaxed text-foreground/85">
            {message || '支付未完成'}
          </p>
          <div className="mt-5 space-y-2">
            <button
              type="button"
              onClick={resumePayment}
              className="w-full cursor-pointer rounded-full bg-gradient-to-r from-[#ff8a00] via-[#ff6a00] to-[#ff4d00] py-3 text-[14px] font-semibold text-white shadow-[0_16px_32px_-18px_rgba(255,80,0,0.6)] transition-transform active:scale-[0.99]"
            >
              重试
            </button>
            <Link
              href="/"
              className="block w-full rounded-full border border-border py-3 text-center text-[14px] text-muted-foreground"
            >
              返回首页
            </Link>
          </div>
        </section>
      )}
    </Shell>
  );
};

const ClockIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

const LockIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <rect x="4" y="10" width="16" height="11" rx="2.5" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
);

const PageHeader: React.FC = () => (
  <header className="relative flex items-center justify-between pb-4 pt-2">
    <Link
      href="/"
      className="flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors active:bg-muted"
      aria-label="返回首页"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 5 8 12l7 7" />
      </svg>
    </Link>
    <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[15px] font-medium text-foreground/85">
      收银台
    </span>
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[10.5px] text-muted-foreground shadow-sm">
      <LockIcon className="size-3" />
      安全支付
    </span>
  </header>
);

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="pay-shell relative h-[var(--app-height)] w-full overflow-y-auto overscroll-y-contain bg-background text-foreground">
    <div aria-hidden className="pay-glow pointer-events-none absolute inset-x-0 top-0 h-80" />
    <div className="relative mx-auto flex min-h-full w-full max-w-[430px] flex-col px-4 pb-[calc(var(--safe-bottom)+20px)] pt-[calc(var(--safe-top)+8px)]">
      {children}
    </div>
  </div>
);

const RESULT_TONE = {
  success: {
    glow: 'bg-[#0aa653]/25',
    circle: 'bg-[#0aa653]/10 text-[#0a9d50] ring-[#0aa653]/25 dark:text-[#4ade80]',
  },
  warning: {
    glow: 'bg-[#faad14]/25',
    circle: 'bg-[#faad14]/10 text-[#c47b00] ring-[#faad14]/25 dark:text-[#fbbf24]',
  },
  error: {
    glow: 'bg-destructive/25',
    circle: 'bg-destructive/10 text-destructive ring-destructive/25',
  },
} as const;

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
  const meta = RESULT_TONE[tone];
  return (
    <Shell>
      <PageHeader />
      <div className="flex flex-1 items-center justify-center py-6">
        <section className="w-full overflow-hidden rounded-[24px] border border-border bg-card px-6 py-9 text-center shadow-[0_20px_55px_-34px_rgba(15,23,42,0.45)] dark:shadow-[0_28px_70px_-32px_rgba(0,0,0,0.95)]">
          <div className="relative mx-auto flex size-16 items-center justify-center">
            <span aria-hidden className={cn('absolute inset-0 rounded-full blur-2xl', meta.glow)} />
            <span
              className={cn(
                'relative flex size-16 items-center justify-center rounded-full ring-1',
                meta.circle,
              )}
            >
              {tone === 'success' ? (
                <IconCircleCheck className="size-8" />
              ) : (
                <IconCircleAlert className="size-8" />
              )}
            </span>
          </div>
          <h1 className="mt-5 text-[21px] font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mx-auto mt-2 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
            {message}
          </p>
          {amountParts && (
            <p className="mt-6 text-[34px] font-bold tracking-tight text-foreground">
              ¥{amountParts.yuan}.{amountParts.cents}
            </p>
          )}
          {channelLabel && (
            <p className="mt-1 text-[11.5px] text-muted-foreground">{channelLabel}</p>
          )}
          <div className="mt-8 overflow-hidden rounded-full bg-foreground shadow-[0_16px_32px_-20px_rgba(0,0,0,0.55)]">
            <Link
              href="/"
              className="block w-full px-8 py-3.5 text-center text-[15px] font-medium text-background"
            >
              返回首页
            </Link>
          </div>
          <p className="mt-6 text-[11px] tracking-[0.16em] text-muted-foreground/60">{SITE_NAME}</p>
        </section>
      </div>
    </Shell>
  );
};
