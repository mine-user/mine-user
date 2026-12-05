'use client';

import React, { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { AnimatePresence } from '@/vendor/motion/react/index.mjs';
import * as m from '@/vendor/motion/react-m/index.mjs';
import cubismCoreUrl from '@/vendor/live2d/assets/live2dcubismcore.min.js?url';

import { Loading } from './loading';

import { BasicsProps } from '@/components/ui/types';

import useEventEmitter, { EventEmitter } from '@/hooks/use-event-emitter';
import useExternal from '@/hooks/use-external';
import { PAGE_RESTORE_EVENT, markSiteContentReady } from '@/lib/app-events';

import { AvatarEvent } from './events';

const AvatarCore = lazy(() => import('./avatar-core.tsx'));

/** 首次初始化超时：资源异常时保留完整轮廓，避免无限转圈 */
const INIT_TIMEOUT_MS = 8000;

/** 后台恢复后初始化超时：超时就退回静态形象，避免 WebGL context 未恢复时一直转圈 */
const RESTORE_INIT_TIMEOUT_MS = 8000;

/** context 丢失后的恢复超时：浏览器迟迟不给 restored 事件时同样退回静态形象 */
const CONTEXT_LOST_FALLBACK_MS = 5000;

type IAvatarProps = BasicsProps & {
  event$?: EventEmitter<AvatarEvent>;
};

let detectedWebGLSupport: boolean | undefined;

const detectWebGL = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (detectedWebGLSupport !== undefined) return detectedWebGLSupport;
  try {
    const canvas = document.createElement('canvas');
    detectedWebGLSupport = Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')),
    );
  } catch {
    detectedWebGLSupport = false;
  }
  return detectedWebGLSupport;
};

const AvatarStatus = ({ failed = false }: { failed?: boolean }) => (
  <div
    className="flex size-full flex-col items-center justify-center gap-3 bg-[#101722] text-center"
    role="status"
    aria-live="polite"
  >
    <Loading className="size-16 border-4" insideClassName="border-[3px]" />
    <span className="px-3 text-xs tracking-wide text-white/45">
      {failed ? '虚拟形象暂未加载，请刷新重试' : '虚拟形象加载中'}
    </span>
  </div>
);

type WebGLSupport = 'checking' | 'supported' | 'unsupported';

const subscribeToWebGLSupport = () => () => {};
const getWebGLSupport = (): WebGLSupport => (detectWebGL() ? 'supported' : 'unsupported');
const getServerWebGLSupport = (): WebGLSupport => 'checking';

export const Avatar: React.FC<IAvatarProps> = ({ event$ }) => {
  const webglSupport = useSyncExternalStore(
    subscribeToWebGLSupport,
    getWebGLSupport,
    getServerWebGLSupport,
  );
  const [failed, setFailed] = useState(false);
  const [init, setInit] = useState(false);
  const initRef = useRef(false);
  const setInitState = React.useCallback((ready: boolean) => {
    initRef.current = ready;
    setInit(ready);
  }, []);

  const cubismSDKStatus = useExternal(
    webglSupport === 'supported' ? cubismCoreUrl : undefined,
    {
      js: {
        async: true,
      },
    },
  );

  useEffect(() => {
    if (webglSupport === 'unsupported' || failed || cubismSDKStatus === 'error') {
      markSiteContentReady();
    }
  }, [webglSupport, failed, cubismSDKStatus]);

  useEffect(() => {
    if (webglSupport !== 'supported' || failed || init) return;
    const timer = window.setTimeout(() => {
      if (initRef.current) return;
      setFailed(true);
      event$?.emit(AvatarEvent.FAILED);
    }, INIT_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [webglSupport, failed, init, event$]);

  const [instanceKey, setInstanceKey] = useState(0);
  const contextLostTimerRef = useRef<number | undefined>(undefined);
  const clearContextLostTimer = React.useCallback(() => {
    if (contextLostTimerRef.current !== undefined) {
      window.clearTimeout(contextLostTimerRef.current);
      contextLostTimerRef.current = undefined;
    }
  }, []);
  const restart = React.useCallback(() => {
    clearContextLostTimer();
    setInitState(false);
    setFailed(false);
    setInstanceKey((current) => current + 1);
    event$?.emit(AvatarEvent.LOADING);
  }, [clearContextLostTimer, event$, setInitState]);

  useEffect(() => () => clearContextLostTimer(), [clearContextLostTimer]);

  // 后台恢复只认协调器的统一信号；restart 后加超时兜底，
  // 若 WebGL context 长时间后台丢失、初始化事件没回来，就退回静态形象而不是一直转圈。
  useEffect(() => {
    let restoreTimer: number | undefined;

    const handleRestore = () => {
      // 正常运行中的实例不重建：Pixi 销毁渲染器时会调用 WEBGL_lose_context，
      // 每切回一次标签页就主动丢一次上下文，Firefox 控制台会打印
      // "WebGL context was lost."；重建还要重下模型纹理。
      // 只有确实失效（context 丢失后未恢复 / 初始化失败）才走重建。
      if (initRef.current) return;

      restart();
      if (restoreTimer !== undefined) window.clearTimeout(restoreTimer);
      restoreTimer = window.setTimeout(() => {
        // 8 秒仍未 INIT，说明这次恢复初始化卡死，走失败态显示静态形象
        if (!initRef.current) {
          setFailed(true);
          event$?.emit(AvatarEvent.FAILED);
        }
      }, RESTORE_INIT_TIMEOUT_MS);
    };

    window.addEventListener(PAGE_RESTORE_EVENT, handleRestore);
    return () => {
      if (restoreTimer !== undefined) window.clearTimeout(restoreTimer);
      window.removeEventListener(PAGE_RESTORE_EVENT, handleRestore);
    };
  }, [restart, event$]);

  const avatarEvent$ = useEventEmitter<AvatarEvent>();
  avatarEvent$.useSubscription((target) => {
    switch (target) {
      case AvatarEvent.CONTEXT_LOST: {
        setInitState(false);
        event$?.emit(AvatarEvent.LOADING);
        // 浏览器不一定能修复上下文：超过兜底时间仍未 restored 就退回静态形象，
        // 避免 GPU 侧已放弃时页面一直停在转圈状态。
        clearContextLostTimer();
        contextLostTimerRef.current = window.setTimeout(() => {
          contextLostTimerRef.current = undefined;
          if (initRef.current) return;
          setFailed(true);
          event$?.emit(AvatarEvent.FAILED);
        }, CONTEXT_LOST_FALLBACK_MS);
        break;
      }
      case AvatarEvent.CONTEXT_RESTORED: {
        restart();
        break;
      }
      case AvatarEvent.INIT: {
        clearContextLostTimer();
        setInitState(true);
        event$?.emit(AvatarEvent.INIT);
        // 模型已就绪：先让头像退出，模型延迟 0.2s 再淡入，避免两者叠加出现重影
        event$?.emit(AvatarEvent.SHOW);
        break;
      }
      case AvatarEvent.FAILED: {
        setFailed(true);
        event$?.emit(AvatarEvent.FAILED);
        break;
      }
    }
  });

  const unavailable = failed || webglSupport === 'unsupported' || cubismSDKStatus === 'error';
  if (webglSupport !== 'supported' || unavailable) return <AvatarStatus failed={unavailable} />;

  return (
    <div className="relative size-full">
      <AnimatePresence>
        {!init && (
          <m.div
            key="avatar-loading"
            className="avatar-loading absolute inset-0 flex items-center justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.2 } }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <AvatarStatus />
          </m.div>
        )}
        <Suspense fallback={null}>
          {cubismSDKStatus === 'ready' && (
            <AvatarCore
              key={`avatar-${instanceKey}`}
              className="size-full"
              initial={{ opacity: 0 }}
              animate={{ opacity: init ? 1 : 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              event$={avatarEvent$}
            />
          )}
        </Suspense>
      </AnimatePresence>
    </div>
  );
};
