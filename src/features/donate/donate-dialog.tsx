'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  IconCircleAlert,
  IconCircleCheck,
  IconLoader,
  IconQrCode,
  IconWallet,
} from '@/components/icons';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { createDonationIntent, DonateError, fetchDonateConfig, queryDonation } from './client';
import type { DonateConfig, DonationIntent } from './types';
import { DONATION_MAX_AMOUNT, DONATION_MIN_AMOUNT } from '@/config/site';
import { captureException, trackEvent } from '@/lib/umami';

type Phase = 'idle' | 'creating' | 'waiting' | 'paid' | 'error';

const POLL_INTERVAL_MS = 3_000;

interface IDonateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const DonateDialog: React.FC<IDonateDialogProps> = ({ open, onOpenChange }) => {
  const router = useRouter();
  const [config, setConfig] = useState<DonateConfig | null>(null);
  const [configStatus, setConfigStatus] = useState<{
    retry: number;
    state: 'loading' | 'ready' | 'error';
  }>({ retry: 0, state: 'loading' });
  const [configRetry, setConfigRetry] = useState(0);
  const [environment] = useState(() => ({
    isMobile: /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(window.navigator.userAgent),
  }));
  const [customAmount, setCustomAmount] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [intent, setIntent] = useState<DonationIntent | null>(null);
  const [message, setMessage] = useState('');
  const [qrState, setQrState] = useState<{
    url: string;
    dataUrl: string;
    failed: boolean;
  } | null>(null);
  /** 用于丢弃关闭弹窗后返回的旧下单结果 */
  const requestSeq = useRef(0);

  const amount = Number(customAmount);
  const configState = configStatus.retry === configRetry ? configStatus.state : 'loading';
  const amountValid =
    Number.isInteger(amount) && amount >= DONATION_MIN_AMOUNT && amount <= DONATION_MAX_AMOUNT;
  const anyChannelConfigured =
    configState === 'ready' &&
    (Boolean(config?.channels.alipay) || Boolean(config?.channels.wechat));
  const submitting = phase === 'creating' || phase === 'waiting';
  const payUrl = intent
    ? `${typeof window === 'undefined' ? '' : window.location.origin}/pay?t=${encodeURIComponent(intent.token)}`
    : '';
  const qrDataUrl = qrState?.url === payUrl ? qrState.dataUrl : '';
  const qrFailed = qrState?.url === payUrl ? qrState.failed : false;

  // 打开时读取渠道开关；关闭后不再重新拉取
  useEffect(() => {
    if (!open) return;

    let active = true;
    fetchDonateConfig()
      .then((next) => {
        if (!active) return;
        setConfig(next);
        setConfigStatus({ retry: configRetry, state: 'ready' });
      })
      .catch(() => {
        if (!active) return;
        setConfig(null);
        setConfigStatus({ retry: configRetry, state: 'error' });
      });

    return () => {
      active = false;
    };
  }, [open, configRetry]);

  // 聚合二维码：内容为站内收银台地址
  useEffect(() => {
    if (!payUrl) return;

    let active = true;
    void import('@/vendor/qrcode/index.mjs')
      .then(({ toDataURL }) =>
        toDataURL(payUrl, {
          margin: 1,
          width: 240,
          color: { dark: '#0b0e12', light: '#ffffff' },
        }),
      )
      .then((dataUrl) => {
        if (active) setQrState({ url: payUrl, dataUrl, failed: false });
      })
      .catch(() => {
        if (active) setQrState({ url: payUrl, dataUrl: '', failed: true });
      });

    return () => {
      active = false;
    };
  }, [payUrl]);

  // 桌面端等待扫码：用意图令牌轮询，任意渠道支付成功都会返回 paid
  useEffect(() => {
    if (phase !== 'waiting' || !intent) return;

    let active = true;
    let timer: number | undefined;
    const deadline = intent.expiresAt;

    const schedule = () => {
      if (Date.now() >= deadline) {
        setPhase('error');
        setMessage('支付码已过期，请重新生成');
        trackEvent('donate-scan', { status: 'timeout' });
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
        const next = await queryDonation(intent.token);
        if (!active) return;
        if (next.status === 'paid') {
          trackEvent('donate-scan', { status: 'paid' });
          setPhase('paid');
          return;
        }
        if (next.status === 'refunded') {
          setMessage('该笔打赏已退款');
          setPhase('error');
          return;
        }
        if (next.status === 'closed') {
          setMessage('订单已关闭，请重新生成支付码');
          setPhase('error');
          trackEvent('donate-scan', { status: 'closed' });
          return;
        }
        schedule();
      } catch (error) {
        if (!active) return;
        if (error instanceof DonateError && (error.status === 404 || error.code === 'INVALID_ORDER')) {
          setPhase('error');
          setMessage('支付码已过期，请重新生成');
          return;
        }
        schedule();
      }
    };

    void check();

    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [phase, intent]);

  const reset = () => {
    requestSeq.current += 1;
    setPhase('idle');
    setIntent(null);
    setQrState(null);
    setMessage('');
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  };

  const handleCreate = async () => {
    if (!anyChannelConfigured || !amountValid) return;

    const seq = ++requestSeq.current;
    setPhase('creating');
    setMessage('');
    trackEvent('donate-intent', { mode: 'single-code' });

    try {
      const next = await createDonationIntent(amount);
      if (seq !== requestSeq.current) return;

      if (environment.isMobile) {
        // 手机直接进入站内收银台，由页面决定 JSAPI / 跳转
        router.push(`/pay?t=${encodeURIComponent(next.token)}`);
        return;
      }

      setIntent(next);
      setPhase('waiting');
    } catch (error) {
      if (seq !== requestSeq.current) return;
      captureException(error, { feature: 'donate-intent' });
      setMessage(error instanceof DonateError ? error.message : '生成支付码失败，请稍后重试');
      setPhase('error');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        overlayClassName="bg-[#07090c]/65 backdrop-blur-md"
        className="site-dialog-content rounded-2xl border-white/10 bg-[#14171c]/92 p-0 text-white shadow-[0_30px_80px_-24px_rgba(0,0,0,0.85)] outline-none backdrop-blur-xl"
        tabIndex={-1}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const content = event.currentTarget as HTMLElement | null;
          content?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="h-px w-full shrink-0 bg-gradient-to-r from-transparent via-[#0295e5]/50 to-transparent" />
        <div className="site-dialog-body">
          <DialogHeader>
            <DialogTitle className="font-playful text-xl tracking-wide text-white/90">
              打赏支持
            </DialogTitle>
            <DialogDescription className="text-white/45">
              感谢你的支持，打赏将用于站点与服务器维护
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-4">
            <div>
              <p className="mb-2 text-sm text-white/70">打赏金额（元）</p>
              <Input
                id="donation-amount"
                name="amount"
                type="number"
                inputMode="numeric"
                min={DONATION_MIN_AMOUNT}
                max={DONATION_MAX_AMOUNT}
                step={1}
                value={customAmount}
                disabled={submitting}
                onChange={(event) => setCustomAmount(event.target.value)}
                placeholder={`输入金额（${DONATION_MIN_AMOUNT}–${DONATION_MAX_AMOUNT}）`}
                className="border-white/15 bg-white/5 text-white placeholder:text-white/35 focus-visible:border-[#0295e5] focus-visible:ring-[#0295e5]/20"
              />
            </div>

            {phase === 'waiting' || phase === 'paid' ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-4">
                {phase === 'paid' ? (
                  <>
                    <IconCircleCheck className="size-10 text-[#64c6f4]" />
                    <p className="text-sm text-[#64c6f4]">支付成功，感谢你的支持！</p>
                    <p className="text-xs text-white/40">
                      已收到 ¥{amount.toFixed(2)} 的打赏
                    </p>
                  </>
                ) : (
                  <>
                    {qrDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={qrDataUrl}
                        alt="聚合支付二维码"
                        width={240}
                        height={240}
                        className="size-44 rounded-lg bg-white p-1"
                      />
                    ) : qrFailed ? (
                      <div className="flex size-44 flex-col items-center justify-center gap-2 rounded-lg bg-white/10 px-3 text-center">
                        <IconCircleAlert className="size-6 text-[#ff8a8a]" />
                        <span className="text-xs text-white/60">
                          二维码生成失败，请重新生成
                        </span>
                      </div>
                    ) : (
                      <div className="flex size-44 items-center justify-center rounded-lg bg-white/10">
                        <IconLoader className="size-6 animate-spin text-white/50" />
                      </div>
                    )}
                    <p className="flex items-center gap-1.5 text-sm text-white/60">
                      <IconQrCode className="size-4" />
                      打开微信或支付宝扫一扫
                    </p>
                    <p className="flex items-center gap-1 text-xs text-white/35">
                      <IconLoader className="size-3 animate-spin" />
                      支付后自动确认，无需刷新
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {configState === 'loading' && (
                  <p role="status" className="text-xs text-white/40">
                    正在读取支付渠道…
                  </p>
                )}
                {configState === 'error' && (
                  <p
                    role="alert"
                    className="flex items-center gap-2 text-xs text-[#ff8a8a]"
                  >
                    支付渠道配置加载失败。
                    <button
                      type="button"
                      onClick={() => setConfigRetry((value) => value + 1)}
                      className="cursor-pointer underline underline-offset-2 hover:text-white"
                    >
                      重试
                    </button>
                  </p>
                )}
                {configState === 'ready' && !anyChannelConfigured && (
                  <p className="flex items-start gap-2 rounded-lg border border-[#ffd166]/20 bg-[#ffd166]/5 p-3 text-sm text-[#ffd166]">
                    <IconCircleAlert className="mt-0.5 size-4 shrink-0" />
                    打赏渠道暂未开通，站长完成商户配置后即可使用。
                  </p>
                )}
                {message && (
                  <p role="alert" className="text-sm text-[#ff8a8a]">
                    {message}
                  </p>
                )}
                <p className="text-xs leading-relaxed text-white/35">
                  生成一张聚合支付码，微信、支付宝均可扫码，量力而行即可。
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="ghost"
              className="text-white/60 hover:bg-white/10 hover:text-white"
              onClick={() => handleOpenChange(false)}
            >
              关闭
            </Button>
            {phase === 'paid' ? (
              <Button
                type="button"
                onClick={() => handleOpenChange(false)}
                className="bg-[#0295e5] text-white hover:bg-[#0295e5]/90"
              >
                <IconCircleCheck className="size-4" />
                完成
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleCreate}
                disabled={!anyChannelConfigured || !amountValid || submitting}
                className="bg-[#0295e5] text-white shadow-[0_8px_24px_-8px_rgba(2_149_229_0.5)] hover:bg-[#0295e5]/90"
              >
                {phase === 'creating' ? (
                  <>
                    <IconLoader className="size-4 animate-spin" />
                    生成中…
                  </>
                ) : phase === 'waiting' ? (
                  <>
                    <IconLoader className="size-4 animate-spin" />
                    等待支付…
                  </>
                ) : phase === 'error' ? (
                  <>
                    <IconCircleAlert className="size-4" />
                    重新生成
                  </>
                ) : environment.isMobile ? (
                  <>
                    <IconWallet className="size-4" />
                    前往支付
                  </>
                ) : (
                  <>
                    <IconQrCode className="size-4" />
                    生成支付码
                  </>
                )}
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};
