'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { cn } from '@/lib/utils';

import { SITE_BASE_PATH, SITE_MUSIC, STATIC_API_PREFIX, type MusicTrack } from '@/config/site';
import { fetchLyricViaJsonp } from '@/features/music/client-qq-music';
import { resolvePlayUrlViaJsonp } from '@/features/music/client-qq-vkey';

const STORAGE_KEY = 'site-music-index';
const MODE_KEY = 'site-music-mode';

/**
 * 播放模式说明：
 *  - list：顺序播放到头后从头开始（index + 1) % len）；
 *  - single：单曲循环，不切歌，复用 audio loop=true 或 fire ended；
 *  - shuffle：随机播放，ended 时遍历 tracks 随机选一首
 */
type PlayMode = 'list' | 'single' | 'shuffle';
const MODE_ORDER: readonly PlayMode[] = ['list', 'single', 'shuffle'];
const MODE_LABEL: Record<PlayMode, string> = {
  list: '列表循环',
  single: '单曲循环',
  shuffle: '随机播放',
};

// 端点按部署形态解析：
//  - 主站/本地：同源动态路由（服务端代理 QQ 接口，可带 QQ_MUSIC_COOKIE）；
//  - Pages（STATIC_API_PREFIX 非空，纯静态托管）：歌单/歌词由
//    client-qq-music.ts 的 JSONP 直连 QQ 在线获取（游客态），
//    播放地址由 client-qq-vkey.ts 的 JSONP 解析（vkey 有时效，无法预生成），
//    下方的同源端点请求在 Pages 上自然失败后由调用方切换到 JSONP 分支。
const PLAYLIST_ENDPOINT = '/api/music/playlist';
const playEndpoint = (songmid: string) =>
  `/api/music/play?songmid=${encodeURIComponent(songmid)}`;
const lyricEndpoint = (songmid: string) =>
  `/api/music/lyric?songmid=${encodeURIComponent(songmid)}`;

// VIP 播放直链快照（GitHub Actions 每 6h 用 QQ_MUSIC_COOKIE 刷新，
// 见 music-snapshot.yml）：模块级缓存，避免每首歌重复拉取；
// 加载失败记为 null 不再重试（下次整页导航时重新尝试）。
let playUrlsSnapshot: Record<string, string> | null | undefined;
const loadPlayUrlsSnapshot = async (): Promise<Record<string, string> | null> => {
  if (playUrlsSnapshot !== undefined) return playUrlsSnapshot;
  try {
    const res = await fetch(`${SITE_BASE_PATH}/music-data/play-urls.json`, { cache: 'no-store' });
    playUrlsSnapshot = res.ok ? ((await res.json()) as Record<string, string>) : null;
  } catch {
    playUrlsSnapshot = null;
  }
  return playUrlsSnapshot;
};

const EMPTY_TRACK: MusicTrack = { songmid: '', title: '未知歌曲' };

const readSavedMode = (): PlayMode => {
  if (typeof window === 'undefined') return 'list';
  const s = window.localStorage.getItem(MODE_KEY);
  return s === 'single' || s === 'shuffle' ? s : 'list';
};

/** 列表行高：size-8 32px + button 边距 12px = 44px */
const ROW_HEIGHT = 44;
/** 虚拟列表上下预加载行数 */
const OVERSCAN = 4;
/** 获取播放地址失败时的回退延迟（/api/music/play，30/min） */
const FAILURE_BACKOFF_MS = 700;
/** 429 后等待重试（429 通常伴随 Retry-After，这里取固定 4s 兜底） */
const RETRY_AFTER_MS = 4000;

interface LyricLine {
  time: number;
  text: string;
}

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const rawLine of lrc.split(/\r?\n/)) {
    const text = rawLine.replace(/\[[^\]]*\]/g, '').trim();
    if (!text) continue;

    for (const match of rawLine.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)) {
      const milliseconds = Number((match[3] ?? '0').padEnd(3, '0').slice(0, 3));
      lines.push({
        time: Number(match[1]) * 60 + Number(match[2]) + milliseconds / 1000,
        text,
      });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function findActiveLyric(lines: readonly LyricLine[], time: number): number {
  let low = 0;
  let high = lines.length - 1;
  let active = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= time) {
      active = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return active;
}

const readSavedIndex = (length: number): number => {
  if (typeof window === 'undefined' || length === 0) return 0;
  const saved = Number(window.localStorage.getItem(STORAGE_KEY));
  return Number.isInteger(saved) && saved >= 0 && saved < length ? saved : 0;
};

type IconButtonProps = React.ComponentPropsWithoutRef<'button'> & {
  label: string;
};

const IconButton: React.FC<IconButtonProps> = ({ label, className, children, ...props }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button
        type="button"
        aria-label={label}
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-full text-white/55 transition-colors',
          'hover:bg-white/[0.06] hover:text-[color:var(--accent-ink-strong)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--accent-ink)]',
          className,
        )}
        {...props}
      >
        {children}
      </button>
    </TooltipTrigger>
    <TooltipContent sideOffset={12}>{label}</TooltipContent>
  </Tooltip>
);

const MusicIcon: React.FC<{ spinning?: boolean }> = ({ spinning }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={cn('size-5', spinning && 'animate-spin')}
  >
    <path d="M9 18V6l10-2v12" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="16" cy="16" r="3" />
  </svg>
);

const PlayIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 fill-current">
    <path d="M8 5.5v13l10-6.5-10-6.5Z" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
    className="size-3.5"
  >
    <path d="M9 5v14M15 5v14" />
  </svg>
);

const PrevIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 fill-current">
    <path d="M7 5h2v14H7zM19 5v14l-9-7 9-7Z" />
  </svg>
);

const NextIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 fill-current">
    <path d="M15 5h2v14h-2zM5 5v14l9-7-9-7Z" />
  </svg>
);

const VolumeIcon: React.FC<{ muted: boolean }> = ({ muted }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="size-3.5"
  >
    <path d="M4 9v6h4l5 4V5L8 9H4Z" />
    {muted ? <path d="m17 9 4 6M21 9l-4 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7" />}
  </svg>
);

const ListIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="size-3.5"
  >
    <path d="M4 6h10M4 12h10M4 18h7" />
    <circle cx="18" cy="16" r="2.4" />
    <path d="M20.4 16V9.5l-3 .7" />
  </svg>
);

const LyricsIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="size-3.5"
  >
    <path d="M5 4h14v16H5ZM8 8h8M8 12h8M8 16h5" />
  </svg>
);

const ModeLoopIcon: React.FC<{ mode: PlayMode }> = ({ mode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="size-3.5"
  >
    {/* 循环箭头表示 loop，中间数字 1 / 交叉线 */}
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    {mode === 'single' ? <text x="12" y="14.6" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor" stroke="none">1</text> : null}
    {mode === 'shuffle' ? <path d="m7 9 4 6M7 15l4-6" strokeWidth="1.5" /> : null}
  </svg>
);

export const MusicPlayer: React.FC = () => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const pendingPlayRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const lyricsRef = useRef<HTMLDivElement>(null);
  const lyricsCacheRef = useRef(new Map<string, readonly LyricLine[]>());
  const resolvingSrcRef = useRef(new Set<string>());
  const failedSrcRef = useRef(new Set<string>());

  const [isDesktop, setIsDesktop] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricLines, setLyricLines] = useState<readonly LyricLine[]>([]);
  const [lyricsStatus, setLyricsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [lyricsLoadedKey, setLyricsLoadedKey] = useState<string>('');
  // 记录滚动位置以计算虚拟列表，避免频繁的 setState 60fps 触发重排
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(0);
  const [tracks, setTracks] = useState<readonly MusicTrack[]>([]);
  const [srcBySongmid, setSrcBySongmid] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(() => readSavedIndex(0));
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mode, setMode] = useState<PlayMode>(readSavedMode);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  /** 429 重试计数器 +1，用于触发重试逻辑 */
  const [retryNonce, setRetryNonce] = useState(0);
  const consecutiveFailuresRef = useRef(0);

  const syncPlayingFromMedia = useCallback((media: HTMLMediaElement) => {
    setPlaying(!media.paused && !media.ended);
  }, []);

  /** play() 被浏览器拒绝时的处理：自动播放策略拦截，记录 pendingPlayRef，用户交互后恢复播放 */
  const handlePlayRejected = useCallback(
    (media: HTMLMediaElement, error: unknown) => {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError') {
        pendingPlayRef.current = true;
        setPlaying(false);
        setNotice('播放被浏览器拦截，请点击播放按钮或进行页面交互');
        return;
      }
      syncPlayingFromMedia(media);
    },
    [syncPlayingFromMedia],
  );

  const current = tracks[index] ?? tracks[0] ?? EMPTY_TRACK;
  const hasTrack = tracks.length > 0;
  const currentSongmid = current.songmid;
  const currentSrc = currentSongmid ? srcBySongmid[currentSongmid] : undefined;
  const lyricKey = currentSongmid || undefined;

  useEffect(() => {
    const media = window.matchMedia('(min-width: 640px)');
    const update = () => setIsDesktop(media.matches);
    const frame = window.requestAnimationFrame(update);
    media.addEventListener('change', update);
    return () => {
      window.cancelAnimationFrame(frame);
      media.removeEventListener('change', update);
    };
  }, []);

  // 桌面端且启用音乐组件时，获取播放列表；移动端不请求以减少带宽和性能损耗
  useEffect(() => {
    if (!isDesktop || !SITE_MUSIC.enabled) return;
    let cancelled = false;
    setTracks([]);
    void (async () => {
      try {
        // Pages（静态托管）：歌单读 Actions 定时快照（music-data/playlist.json，
        // 见 music-snapshot.yml —— 歌单接口被 QQ Referer/模块校验阻断，无法游客
        // JSONP 拉取）；主站走同源 API。
        const list = STATIC_API_PREFIX
          ? await (async () => {
              const res = await fetch(`${SITE_BASE_PATH}/music-data/playlist.json`, {
                cache: 'no-store',
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              return (await res.json()) as MusicTrack[];
            })()
          : await (async () => {
              const res = await fetch(PLAYLIST_ENDPOINT, { cache: 'no-store' });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              return (await res.json()) as MusicTrack[];
            })();
        if (cancelled || !Array.isArray(list)) return;
        setTracks(list);
        setIndex((prev) => (prev >= 0 && prev < list.length ? prev : 0));
      } catch {
        if (!cancelled) setNotice('播放列表加载失败');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  // 自动解析播放地址：当 playing 且 currentSrc 为空时发起请求 /api/music/play，解析失败后尝试 /api/music/play 的 CDN 备用方案
  // 解析失败或 429 限流时，跳过该曲目自动播放下一首
  useEffect(() => {
    if (!playing || !currentSongmid || currentSrc) return;
    if (resolvingSrcRef.current.has(currentSongmid)) return;

    let cancelled = false;
    let timer: number | undefined;
    resolvingSrcRef.current.add(currentSongmid);
    const songmid = currentSongmid;
    void (async () => {
      let resolved = false;
      let rateLimited = false;
      let retryAfterSec = 0;
      let serverFailed = false;
      // Pages：优先用定时快照的 VIP 播放直链（GitHub Actions 每 6h 刷新）；
      // 未命中（免费曲 / 快照过期 / 未配置）则落入下方 JSONP 游客解析。
      if (STATIC_API_PREFIX) {
        const snapshot = await loadPlayUrlsSnapshot();
        const snapshotUrl = snapshot?.[songmid];
        if (snapshotUrl && !cancelled) {
          resolvingSrcRef.current.delete(songmid);
          setSrcBySongmid((prev) => ({ ...prev, [songmid]: snapshotUrl }));
          return;
        }
      }
      try {
        const res = await fetch(playEndpoint(songmid), { cache: 'no-store' });
        if (res.status === 429) {
          rateLimited = true;
          retryAfterSec = Number(res.headers.get('Retry-After')) || 0;
        }
        if (res.ok) {
          const data = (await res.json()) as { url?: string | null };
          if (data.url) {
            setSrcBySongmid((prev) => ({ ...prev, [songmid]: data.url as string }));
            resolved = true;
          } else {
            // 200 + url:null → 服务器返回了空地址，可能是 QQ 音乐 IP 封禁或 CDN 策略问题
            serverFailed = true;
          }
        } else {
          serverFailed = true;
        }
      } catch {
        /* JSONP 解析兜底 */
        serverFailed = true;
      } finally {
        resolvingSrcRef.current.delete(songmid);
      }
      if (resolved || cancelled) return;

      // 429 限流或 JSONP 解析失败时，尝试使用备用 CDN 地址 /api/music/play?songmid=xxx&cdn=1
      // 429 通常伴随 Retry-After 响应头，若没有则使用固定 4s 等待重试
      // 注意：如果 API 服务本身不可用，建议检查服务器配置或联系管理员
      if (serverFailed) {
        try {
          const url = await resolvePlayUrlViaJsonp(songmid, SITE_MUSIC.quality);
          if (cancelled) return;
          setSrcBySongmid((prev) => ({ ...prev, [songmid]: url }));
          return;
        } catch {
          /* JSONP 解析失败：可能是网络问题或 IP 被封禁 */
        }
      }
      if (cancelled) return;

      // 429 限流 + JSONP 也失败，等待重试计数器 +1，用于触发重试逻辑
      if (rateLimited) {
        const delay = Math.min(60_000, Math.max(RETRY_AFTER_MS, retryAfterSec * 1000));
        setNotice('请求过于频繁，请稍后重试');
        timer = window.setTimeout(() => {
          if (!cancelled) setRetryNonce((n) => n + 1);
        }, delay);
        return;
      }

      failedSrcRef.current.add(songmid);
      consecutiveFailuresRef.current += 1;

      // 自动跳过：尝试寻找下一首可播放曲目，若全部失败则提示用户并停止播放
      let nextIndex = -1;
      for (let step = 1; step <= tracks.length; step += 1) {
        const candidate = (index + step) % tracks.length;
        const mid = tracks[candidate]?.songmid;
        if (mid && !failedSrcRef.current.has(mid)) {
          nextIndex = candidate;
          break;
        }
      }
      if (nextIndex < 0) {
        setNotice('所有曲目解析失败，请检查 API 配置');
        setPlaying(false);
        return;
      }

      setNotice('解析失败，自动跳过当前曲目');
      // 延迟切换：防止触发 /api/music/play 的 30/min 限流
      timer = window.setTimeout(() => {
        if (cancelled) return;
        setIndex(nextIndex);
        setCurrentTime(0);
        setDuration(0);
      }, FAILURE_BACKOFF_MS);
    })();

    // 清理函数 / 重试计数器 / 列表切换时的状态重置
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // retryNonce 用于重试触发，不依赖 index/tracks 变化
  }, [playing, currentSongmid, currentSrc, index, tracks, retryNonce]);

  // 歌词加载：当 playing 且歌词 key 变化时请求 /api/music/lyric，解析 LRC 格式
  useEffect(() => {
    if (!playing || !lyricKey) return;

    const cached = lyricsCacheRef.current.get(lyricKey);
    if (cached) {
      setLyricLines(cached);
      setLyricsLoadedKey(lyricKey);
      setLyricsStatus('ready');
      return;
    }

    let cancelled = false;
    setLyricsStatus('loading');
    setLyricsLoadedKey(lyricKey);
    void (async () => {
      try {
        // Pages（静态托管）走 JSONP 直连 QQ 在线获取；主站走同源 API
        const lyricText = STATIC_API_PREFIX
          ? await fetchLyricViaJsonp(lyricKey)
          : await (async () => {
              const res = await fetch(lyricEndpoint(lyricKey), { cache: 'no-store' });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const data = (await res.json()) as { lyric?: string };
              return data.lyric ?? '';
            })();
        if (cancelled) return;
        const lines = parseLrc(lyricText);
        lyricsCacheRef.current.set(lyricKey, lines);
        setLyricLines(lines);
        setLyricsStatus('ready');
      } catch {
        if (!cancelled) {
          lyricsCacheRef.current.set(lyricKey, []);
          setLyricLines([]);
          setLyricsStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [playing, lyricKey]);

  const displayedLyrics = lyricsLoadedKey === lyricKey ? lyricLines : [];
  const activeLyricIndex = findActiveLyric(displayedLyrics, currentTime);

  useEffect(() => {
    if (!lyricsOpen || activeLyricIndex < 0) return;
    const container = lyricsRef.current;
    const activeLine = container?.querySelector<HTMLElement>('[data-active="true"]');
    if (!container || !activeLine) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeLine.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [lyricsOpen, activeLyricIndex, lyricKey]);

  const seekTo = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.min(Math.max(0, time), audio.duration);
    setCurrentTime(audio.currentTime);
  }, []);

  const switchTrack = useCallback(
    (nextIndex: number, autoplay: boolean) => {
      if (tracks.length === 0) return;
      const normalized = ((nextIndex % tracks.length) + tracks.length) % tracks.length;

      if (normalized === index) {
        const audio = audioRef.current;
        if (audio && autoplay && audio.paused) {
          setPlaying(true);
          void audio.play().catch(() => syncPlayingFromMedia(audio));
        }
        return;
      }

      pendingPlayRef.current = autoplay;
      // 更新 playing 状态 + UI 切换，等待 audio 的 onPlay 事件同步实际播放状态
      // 避免直接调用 play() 触发 NotAllowedError，让 useEffect 处理播放逻辑
      setPlaying(autoplay);
      setIndex(normalized);
      setCurrentTime(0);
      setDuration(0);
    },
    [tracks, index, syncPlayingFromMedia],
  );

  // 音频播放错误处理：移除 src 属性 + reload() 尝试恢复
  // 若恢复失败则 setPlaying(false)，并自动切换到下一首
  const handleAudioError = useCallback(() => {
    // 如果没有 currentSrc 或 tracks 为空，直接返回
    if (!currentSrc || tracks.length === 0) return;
    setPlaying(false);

    consecutiveFailuresRef.current += 1;
    if (consecutiveFailuresRef.current > tracks.length) {
      setNotice('连续播放失败，请检查网络或曲目链接');
      return;
    }

    for (let step = 1; step <= tracks.length; step += 1) {
      const next = (index + step) % tracks.length;
      if (tracks[next]?.songmid) {
        setNotice('播放失败，自动切换下一首');
        switchTrack(next, true);
        return;
      }
    }
    setNotice('无可播放曲目');
  }, [currentSrc, index, tracks, switchTrack]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !hasTrack) return;

    // 如果 playing 为 false，说明当前处于暂停状态，尝试调用 play()
    // 注意：浏览器可能阻止自动播放，需用户交互后调用
    // paused 为 true 时，调用 play() 会触发 NotAllowedError，需要 handlePlayRejected 处理
    // 如果 playing 为 true，调用 pause() 暂停播放
    if (!playing) {
      setPlaying(true);
      if (currentSrc) {
        pendingPlayRef.current = false;
        void audio.play().catch((error: unknown) => handlePlayRejected(audio, error));
      } else {
        // 没有 src 时，设置 pendingPlayRef = true，等待 useEffect 解析 src 后触发 play()
        pendingPlayRef.current = true;
      }
    } else {
      pendingPlayRef.current = false;
      setPlaying(false);
      audio.pause();
    }
  }, [hasTrack, currentSrc, playing, handlePlayRejected]);

  useEffect(() => {
    if (!isDesktop || tracks.length === 0 || typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, String(index));
  }, [isDesktop, index, tracks.length]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // 如果没有 src，暂停播放并清除 src，等待解析完成后再重新加载
    if (!currentSrc) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return;
    }

    // src 发生变化时，调用 play() 开始播放
    // preload="none" 避免自动加载音频，节省带宽
    // 当 pendingPlayRef 为 true 时，表示用户已交互，可以安全调用 play()
    // 否则等待用户交互触发 toggle() 或 useEffect 中 pendingPlayRef 变化
    if (!pendingPlayRef.current) return;

    pendingPlayRef.current = false;
    void audio.play().catch((error: unknown) => handlePlayRejected(audio, error));
  }, [currentSrc, handlePlayRejected]);

  useEffect(() => {
    const sync = () => {
      const audio = audioRef.current;
      if (audio) syncPlayingFromMedia(audio);
    };

    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, [syncPlayingFromMedia]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  // 单曲循环模式：设置 audio.loop = true，当 mode === 'single' 时启用
  // 注意：deps 依赖 currentSrc，避免 src 变化时 loop 状态不一致
  useEffect(() => {
    if (audioRef.current) audioRef.current.loop = mode === 'single';
  }, [mode, currentSrc]);

  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined') return;
    window.localStorage.setItem(MODE_KEY, mode);
  }, [isDesktop, mode]);

  const cycleMode = useCallback(() => {
    setMode((m) => MODE_ORDER[(MODE_ORDER.indexOf(m) + 1) % MODE_ORDER.length]);
  }, []);

  // 封面图预加载优化：分批加载 + 优先可见区域 + 空闲时加载剩余
  // 避免一次性预加载 50~100+ 张图片阻塞主线程，导致鼠标特效掉帧
  useEffect(() => {
    if (!listOpen || tracks.length === 0) return;

    let cancelled = false;

    const loadCovers = (
      startIdx: number,
      endIdx: number,
      batchSize: number,
    ) => {
      const slice = tracks
        .slice(Math.max(0, startIdx), Math.min(tracks.length, endIdx))
        .filter((t) => t.cover);

      for (const track of slice.slice(0, batchSize)) {
        if (cancelled) break;
        
        // ✅ 修复 TS2322 报错：显式检查并跳过 undefined，让 TS 确认 track.cover 是 string
        if (!track.cover) continue;

        const image = new Image();
        image.decoding = 'async';
        image.src = track.cover;
        void image.decode().catch(() => {});
      }
    };

    // 第一批：优先加载可见区域 + 上下各 4 首缓冲区（约 12~16 张）
    const visibleStart = Math.floor(scrollTop / ROW_HEIGHT);
    const visibleCount = Math.ceil(viewportH / ROW_HEIGHT);
    const visibleEnd = visibleStart + visibleCount;

    loadCovers(visibleStart - OVERSCAN, visibleEnd + OVERSCAN, 16);

    // 第二批：使用 requestIdleCallback 空闲时加载剩余封面
    const loadRemaining = () => {
      if (cancelled) return;

      const loadedEnd = Math.min(tracks.length, visibleEnd + OVERSCAN);
      const loadedStart = Math.max(0, visibleStart - OVERSCAN);

      // 加载可见区域之后的封面
      if (loadedEnd < tracks.length) {
        loadCovers(loadedEnd, tracks.length, 8);
      }
      // 加载可见区域之前的封面（如果还没加载完）
      if (loadedStart > 0) {
        loadCovers(0, loadedStart, 8);
      }
    };

    let idleId: number | undefined;
    if (typeof requestIdleCallback !== 'undefined') {
      idleId = requestIdleCallback(loadRemaining, { timeout: 2000 });
    } else {
      idleId = window.setTimeout(loadRemaining, 150) as unknown as number;
    }

    return () => {
      cancelled = true;
      if (typeof requestIdleCallback !== 'undefined' && idleId !== undefined) {
        cancelIdleCallback?.(idleId);
      } else if (idleId !== undefined) {
        clearTimeout(idleId as unknown as number);
      }
    };
  }, [listOpen, tracks, scrollTop, viewportH]);

  // 虚拟列表滚动同步：记录 scrollTop 和 viewportH，避免频繁 setState 导致 60fps 触发重排
  useLayoutEffect(() => {
    if (!listOpen) return;
    const el = listRef.current;
    if (!el) return;
    const sync = () => {
      const s = el.scrollTop;
      setViewportH(el.clientHeight);
      // 减少 setState 频率：仅在跨越行边界时更新，避免 60fps 触发重渲染
      setScrollTop((prev) =>
        Math.floor(prev / ROW_HEIGHT) === Math.floor(s / ROW_HEIGHT) ? prev : s,
      );
    };
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', sync);
      ro.disconnect();
    };
  }, [listOpen]);

  // 自动滚动到当前播放曲目：当 listOpen 或 index 变化时，滚动到对应位置
  // 使用 scrollIntoView 的 block: 'nearest' 避免不必要的滚动
  // 虚拟列表已实现 scrollTop 同步，此处仅处理首次打开或切换曲目时的自动滚动
  useLayoutEffect(() => {
    if (!listOpen) return;
    const el = listRef.current;
    if (!el) return;
    const top = index * ROW_HEIGHT;
    const bottom = top + ROW_HEIGHT;
    if (top < el.scrollTop) {
      el.scrollTop = top;
    } else if (bottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = bottom - el.clientHeight;
    }
    setScrollTop(el.scrollTop);
    setViewportH(el.clientHeight);
  }, [listOpen, index]);

  useEffect(() => {
    if (!isDesktop) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key.toLowerCase() !== 'm') return;

      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isTyping) return;

      event.preventDefault();
      toggle();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDesktop, toggle]);

  if (!isDesktop || !SITE_MUSIC.enabled || tracks.length === 0) return null;

  const progress = Number.isFinite(duration) && duration > 0 ? (currentTime / duration) * 100 : 0;
  const toggleLabel = !hasTrack
    ? '暂无曲目'
    : playing
      ? '暂停播放'
      : '播放音乐';

  // 虚拟列表视口计算：基于 scrollTop 和 OVERSCAN，避免渲染过多 DOM 节点
  // viewportH 默认 420，最大 420（适配列表高度）
  const listViewportH = viewportH || 420;
  const vStart = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const vEnd = Math.min(
    tracks.length,
    Math.ceil((scrollTop + listViewportH) / ROW_HEIGHT) + OVERSCAN,
  );

  return (
    <div
      aria-busy={!hasTrack}
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => {
        setExpanded(false);
        setListOpen(false);
        setLyricsOpen(false);
      }}
      className="fixed bottom-5 right-[var(--desktop-edge-inset)] z-40 flex flex-col items-end gap-2"
    >
      <audio
        ref={audioRef}
        src={currentSrc || undefined}
        // 禁用预加载：避免 CDN 自动加载音频导致流量浪费，仅在用户交互后加载
        preload="none"
        onPlay={(event) => syncPlayingFromMedia(event.currentTarget)}
        onPlaying={(event) => syncPlayingFromMedia(event.currentTarget)}
        onPause={(event) => {
          // 如果没有 src，暂停播放并清除 src，等待解析完成后再重新加载
          // 此时不触发 setPlaying(false)，因为用户可能只是点击了暂停
          // 如果 src 存在，则说明是用户手动暂停，更新 playing 状态
          if (!currentSrc) return;
          const media = event.currentTarget;
          window.requestAnimationFrame(() => syncPlayingFromMedia(media));
        }}
        onCanPlay={() => {
          consecutiveFailuresRef.current = 0;
        }}
        onEnded={() => {
          setPlaying(false);
          // 单曲循环模式下 audio.loop 已处理，不需要手动切换
          // 列表循环或随机播放：根据 mode 切换下一首
          if (mode === 'shuffle' && tracks.length > 1) {
            const playable = tracks
              .map((track, position) => ({ track, position }))
              .filter(({ track }) => Boolean(track.songmid));
            if (playable.length === 0) return;
            let picked = playable[0];
            while (picked.position === index && playable.length > 1) {
              picked = playable[Math.floor(Math.random() * playable.length)];
            }
            switchTrack(picked.position, true);
            return;
          }
          switchTrack(index + 1, true);
        }}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onError={handleAudioError}
      />

      {notice ? (
        <p
          role="status"
          className="max-w-[min(320px,calc(100vw-2rem))] rounded-lg border border-[color:var(--hairline)] bg-[#121720]/90 px-3 py-2 text-[11px] leading-snug text-white/70 backdrop-blur-md"
        >
          {notice}
        </p>
      ) : null}

      {lyricsOpen ? (
        <div
          id="site-music-lyrics"
          role="dialog"
          aria-label="歌词面板"
          className={cn(
            'w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-xl',
            'border border-[color:var(--hairline)] bg-[#121720]/90 shadow-2xl backdrop-blur-md',
          )}
        >
          <div className="border-b border-[color:var(--hairline)] px-4 py-3">
            <p className="truncate text-xs font-semibold text-[color:var(--accent-ink-strong)]">
              {current.title}
            </p>
            <p className="mt-0.5 truncate text-[10px] text-white/45">
              {current.artist || '未知歌手'}
            </p>
          </div>
          <div
            ref={lyricsRef}
            className="scrollbar-slim h-60 overflow-y-auto overscroll-contain px-3 py-24"
          >
            {lyricsStatus === 'loading' ? (
              <p className="py-8 text-center text-xs text-white/45">加载中...</p>
            ) : lyricsStatus === 'error' ? (
              <p className="py-8 text-center text-xs text-white/45">歌词加载失败，请重试</p>
            ) : displayedLyrics.length === 0 ? (
              <p className="py-8 text-center text-xs text-white/45">暂无歌词，或歌词格式不支持</p>
            ) : (
              displayedLyrics.map((line, lineIndex) => (
                <button
                  key={`${line.time}-${lineIndex}`}
                  type="button"
                  data-active={lineIndex === activeLyricIndex ? 'true' : undefined}
                  aria-current={lineIndex === activeLyricIndex ? 'true' : undefined}
                  aria-label={`跳转至 ${Math.floor(line.time / 60)} 分 ${Math.floor(line.time % 60)} 秒：${line.text}`}
                  onClick={() => seekTo(line.time)}
                  className={cn(
                    'my-2 block min-h-7 w-full rounded-md px-2 py-1.5 text-center text-sm leading-6 transition-colors',
                    'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--accent-ink)]',
                    lineIndex === activeLyricIndex
                      ? 'bg-white/[0.06] font-semibold text-[color:var(--accent-ink-strong)]'
                      : 'text-white/40 hover:bg-white/[0.03] hover:text-white/70',
                  )}
                >
                  {line.text}
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}

      {listOpen ? (
        <div
          id="site-music-playlist"
          ref={listRef}
          role="dialog"
          aria-label="播放列表"
          className={cn(
            'scrollbar-slim w-[280px] max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain rounded-xl',
            'border border-[color:var(--hairline)] bg-[#121720]/85 shadow-2xl backdrop-blur-md',
          )}
        >
          {/* 虚拟列表：动态 padding 代替 ul padding，避免滚动跳动 */}
          <ul
            className="flex flex-col"
            style={{
              paddingTop: vStart * ROW_HEIGHT + 4,
              paddingBottom: Math.max(0, (tracks.length - vEnd) * ROW_HEIGHT) + 4,
            }}
          >
            {tracks.slice(vStart, vEnd).map((track, i) => {
              const idx = vStart + i;
              const active = idx === index;
              return (
                <li key={`${track.songmid}-${idx}`} style={{ height: ROW_HEIGHT }}>
                  <button
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    aria-label={track.title}
                    onClick={() => switchTrack(idx, true)}
                    className={cn(
                      'flex h-full w-full items-center gap-2.5 px-2.5 text-left transition-colors',
                      active
                        ? 'bg-white/[0.06]'
                        : 'hover:bg-white/[0.04] focus-visible:bg-white/[0.06]',
                      'focus-visible:outline-none disabled:cursor-wait disabled:opacity-60',
                    )}
                  >
                    <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-md bg-white/[0.05] text-white/60">
                      {track.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={track.cover}
                          alt=""
                          decoding="async"
                          className="size-full object-cover"
                        />
                      ) : (
                        <MusicIcon />
                      )}
                      {active && playing ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 grid place-items-center bg-black/50 text-[color:var(--accent-ink)]"
                        >
                          <PauseIcon />
                        </span>
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'min-w-0 flex-1 truncate text-xs',
                            active
                              ? 'font-semibold text-[color:var(--accent-ink-strong)]'
                              : 'text-white/80',
                          )}
                        >
                          {track.title}
                        </span>
                        {track.fee === 'vip' ? (
                          <span
                            aria-label="VIP 专享"
                            className="inline-flex shrink-0 items-center rounded px-1 py-px text-[9px] font-semibold leading-none tracking-wide text-amber-300 ring-1 ring-inset ring-amber-400/30 bg-amber-400/15"
                          >
                            VIP
                          </span>
                        ) : track.fee === 'free' ? (
                          <span
                            aria-label="免费试听"
                            className="inline-flex shrink-0 items-center rounded px-1 py-px text-[9px] font-medium leading-none tracking-wide text-emerald-300/75 bg-emerald-400/10"
                          >
                            免费
                          </span>
                        ) : null}
                      </span>
                      <span className="block truncate text-[10px] leading-tight text-white/45">
                        {track.artist || '未知歌手'}
                      </span>
                    </span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="h-6 w-[2px] shrink-0 rounded-full bg-[color:var(--accent-ink)]"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div
        className={cn(
          'relative flex items-center overflow-hidden rounded-full',
          'transition-[max-width,height,padding,gap,border-color,background-color] duration-300 ease-out',
          expanded
            ? 'h-[2.875rem] max-w-[calc(100vw-2rem)] gap-2 border border-[color:var(--hairline)] bg-[#121720]/45 px-1.5 backdrop-blur-md'
            : 'h-[46px] max-w-[46px] gap-0 border border-transparent bg-transparent p-0',
        )}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={toggle}
              aria-label={toggleLabel}
              disabled={!hasTrack}
              className={cn(
                'relative grid shrink-0 place-items-center overflow-hidden rounded-full',
                'bg-gradient-to-br from-[#37eff9]/20 via-[#0091e4]/20 to-[#64c6f4]/20',
                'text-[color:var(--accent-ink)] ring-1 ring-[color:var(--hairline)]',
                'transition-[width,height,transform,color] hover:scale-105 hover:text-[color:var(--accent-ink-strong)]',
                'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--accent-ink)] disabled:cursor-wait',
                expanded ? 'size-9' : 'size-[44px]',
              )}
            >
              {playing && current.cover ? (
                <span
                  aria-hidden="true"
                  className="size-full animate-spin rounded-full bg-cover bg-center"
                  style={{ backgroundImage: `url("${current.cover}")` }}
                />
              ) : (
                <MusicIcon spinning={playing} />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent sideOffset={12}>{toggleLabel}{!playing ? '（Shift + M）' : ''}</TooltipContent>
        </Tooltip>

        <button
          type="button"
          onClick={toggle}
          className={cn(
            'min-w-0 text-left transition-[max-width,opacity] duration-300 ease-out focus-visible:outline-none',
            expanded ? 'max-w-[8.5rem] opacity-100' : 'max-w-0 opacity-0',
          )}
          aria-label={hasTrack ? toggleLabel : playing ? `播放 ${current.title}` : `暂停 ${current.title}`}
          disabled={!hasTrack}
        >
          <span className="block max-w-[8.5rem] truncate text-xs font-semibold text-white/70">
            {hasTrack ? current.title : '暂无曲目'}
          </span>
          <span className="block max-w-[8.5rem] truncate text-[10px] leading-tight text-white/40">
            {hasTrack ? current.artist || '未知歌手' : '暂无歌手信息'}
          </span>
        </button>

        <div
          className={cn(
            'flex items-center gap-0.5 overflow-hidden transition-[max-width,opacity,margin] duration-300 ease-out',
            expanded ? 'ml-1 max-w-[14rem] border-l border-[color:var(--hairline)] pl-1 opacity-100' : 'ml-0 max-w-0 opacity-0',
          )}
        >
          <IconButton
            label="上一首"
            onClick={() => switchTrack(index - 1, playing)}
            disabled={!hasTrack}
          >
            <PrevIcon />
          </IconButton>
          <IconButton label={playing ? '暂停' : '播放'} onClick={toggle} disabled={!hasTrack}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </IconButton>
          <IconButton label="下一首" onClick={() => switchTrack(index + 1, playing)} disabled={!hasTrack}>
            <NextIcon />
          </IconButton>
          <IconButton label={muted ? '取消静音' : '静音'} onClick={() => setMuted((value) => !value)}>
            <VolumeIcon muted={muted} />
          </IconButton>
          <IconButton
            label={listOpen ? '收起列表' : '播放列表'}
            aria-expanded={listOpen}
            aria-controls="site-music-playlist"
            onClick={() => {
              setListOpen((value) => !value);
              setLyricsOpen(false);
            }}
            className={cn(listOpen && 'bg-white/[0.08] text-[color:var(--accent-ink-strong)]')}
          >
            <ListIcon />
          </IconButton>
          <IconButton
            label={lyricsOpen ? '收起歌词' : '显示歌词'}
            aria-expanded={lyricsOpen}
            aria-controls="site-music-lyrics"
            onClick={() => {
              setLyricsOpen((value) => !value);
              setListOpen(false);
            }}
            disabled={!hasTrack}
            className={cn(lyricsOpen && 'bg-white/[0.08] text-[color:var(--accent-ink-strong)]')}
          >
            <LyricsIcon />
          </IconButton>
          <IconButton
            label={MODE_LABEL[mode]}
            aria-label={`切换播放模式：${MODE_LABEL[mode]}，当前为循环播放`}
            onClick={cycleMode}
            className={cn(mode !== 'list' && 'text-[color:var(--accent-ink-strong)]')}
          >
            <ModeLoopIcon mode={mode} />
          </IconButton>
        </div>

        <div
          className={cn(
            'pointer-events-none absolute bottom-0 h-px overflow-hidden rounded-full bg-[color:var(--hairline)] transition-[left,right,opacity] duration-300 ease-out',
            expanded ? 'left-3 right-3 opacity-100' : 'left-2 right-2 opacity-0',
          )}
        >
          <div
            className="h-full bg-gradient-to-r from-[#37eff9]/60 via-[#0091e4]/40 to-[#64c6f4]/60 transition-[width] duration-200"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      </div>
    </div>
  );
};