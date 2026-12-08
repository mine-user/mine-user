'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { cn } from '@/lib/utils';

import { SITE_MUSIC, type MusicTrack } from '@/config/site';
import { resolvePlayUrlViaJsonp } from '@/features/music/client-qq-vkey';

const STORAGE_KEY = 'site-music-index';
const MODE_KEY = 'site-music-mode';

/**
 * 播放模式：
 *  - list：列表循环（默认），一首完 → (index + 1) % len；
 *  - single：单曲循环，直接给 audio 置 loop=true，浏览器不会 fire ended；
 *  - shuffle：随机播放，ended 时从 tracks 中随机取不同于当前的一首。
 */
type PlayMode = 'list' | 'single' | 'shuffle';
const MODE_ORDER: readonly PlayMode[] = ['list', 'single', 'shuffle'];
const MODE_LABEL: Record<PlayMode, string> = {
  list: '列表循环',
  single: '单曲循环',
  shuffle: '随机播放',
};

const PLAYLIST_ENDPOINT = '/api/music/playlist';
const playEndpoint = (songmid: string) =>
  `/api/music/play?songmid=${encodeURIComponent(songmid)}`;
const lyricEndpoint = (songmid: string) =>
  `/api/music/lyric?songmid=${encodeURIComponent(songmid)}`;

const EMPTY_TRACK: MusicTrack = { songmid: '', title: '音乐' };

const readSavedMode = (): PlayMode => {
  if (typeof window === 'undefined') return 'list';
  const s = window.localStorage.getItem(MODE_KEY);
  return s === 'single' || s === 'shuffle' ? s : 'list';
};

/** 列表行高： size-8 封面 32px + button 上下内边距 12px = 44px，与渲染时的 li 高度保持同步 */
const ROW_HEIGHT = 44;
/** 虚拟列表上下缓冲行数：避免快速滞回时露白 */
const OVERSCAN = 4;
/** 解析失败切歌前的退避：避免快速连跳打爆 /api/music/play（30/min）限流形成死亡螺旋 */
const FAILURE_BACKOFF_MS = 700;
/** 命中 429 限流后的冷却，等滑动窗口恢复再继续切歌 */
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
    <path d="M15 5h2v14h-2zM5 5v14l9-7L5 5Z" />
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
    <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />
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
    {/* 外框三种模式共用一套 loop 箭头，中心小字 / 小图标区分 */}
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
  const [lyricsLoadedKey, setLyricsLoadedKey] = useState<string>();
  // 虚拟滞回限制封面并发请求，也避免原生懒加载触发 Edge 的 LazyLoad intervention。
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
  /** 429 冷却后 +1，用于驱动同一首歌重新解析 */
  const [retryNonce, setRetryNonce] = useState(0);
  const consecutiveFailuresRef = useRef(0);

  const syncPlayingFromMedia = useCallback((media: HTMLMediaElement) => {
    setPlaying(!media.paused && !media.ended);
  }, []);

  /** play() 被拒时区分原因：自动播放策略（手势已过期）需提示用户再点一次，其它按加载失败处理 */
  const handlePlayRejected = useCallback(
    (media: HTMLMediaElement, error: unknown) => {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError') {
        pendingPlayRef.current = true;
        setPlaying(false);
        setNotice('音源已就绪，再点一次播放即可');
        return;
      } else {
        syncPlayingFromMedia(media);
      }
      console.warn('[music] audio.play() 被拒绝', {
        name,
        message: error instanceof Error ? error.message : String(error),
      });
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

  // 桌面宽度下异步拉取在线歌单；失败时给提示，曲目为空则播放器保持隐藏。
  useEffect(() => {
    if (!isDesktop || !SITE_MUSIC.enabled) return;
    let cancelled = false;
    setTracks([]);
    void (async () => {
      try {
        const res = await fetch(PLAYLIST_ENDPOINT, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = (await res.json()) as MusicTrack[];
        if (cancelled || !Array.isArray(list)) return;
        setTracks(list);
        setIndex((prev) => (prev >= 0 && prev < list.length ? prev : 0));
      } catch {
        if (!cancelled) setNotice('歌单加载失败，请稍后重试');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  // 仅在「正在播放」时按需解析播放直链：暂停/仅浏览列表不请求 /play，避免后台扫歌撞限流。
  // 解析失败自动跳到下一首未失败的候选；429 则冷却后重试当前曲；所有候选都失败则暂停。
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
      try {
        const res = await fetch(playEndpoint(songmid), { cache: 'no-store' });
        if (res.status === 429) {
          rateLimited = true;
          retryAfterSec = Number(res.headers.get('Retry-After')) || 0;
        }
        if (res.ok) {
          const data = (await res.json()) as { url?: string };
          if (data.url) {
            setSrcBySongmid((prev) => ({ ...prev, [songmid]: data.url as string }));
            resolved = true;
          }
        } else {
          serverFailed = true;
        }
      } catch {
        /* 网络异常：走 JSONP 兜底 */
        serverFailed = true;
      } finally {
        resolvingSrcRef.current.delete(songmid);
      }
      if (resolved || cancelled) return;

      // 同源 /api 失败（海外 Vercel 被 QQ 地区限制 / 限流）时，改用访客自己的 IP 直连 QQ。
      // 浏览器是游客身份，拿不到 Cookie/VIP 权限；但 fee 由服务端按其所在地区标注，
      // 「地区受限」在海外响应里也可能显示为 VIP，因此不能凭 fee 跳过 JSONP——
      // 真正的付费曲 JSONP 会立即返回空 purl，开销很小。
      if (serverFailed) {
        try {
          const url = await resolvePlayUrlViaJsonp(songmid, SITE_MUSIC.quality);
          if (cancelled) return;
          setSrcBySongmid((prev) => ({ ...prev, [songmid]: url }));
          return;
        } catch {
          /* JSONP 也失败：继续走下面的限流/跳过逻辑 */
        }
      }
      if (cancelled) return;

      // 429 且 JSONP 也失败：可能是访客网络也受限，冷却后重试同一首，不加入失败集合
      if (rateLimited) {
        const delay = Math.min(60_000, Math.max(RETRY_AFTER_MS, retryAfterSec * 1000));
        setNotice('解析过于频繁，稍后自动重试');
        timer = window.setTimeout(() => {
          if (!cancelled) setRetryNonce((n) => n + 1);
        }, delay);
        return;
      }

      failedSrcRef.current.add(songmid);
      consecutiveFailuresRef.current += 1;

      // 从下一首开始找一圈，跳过本会话已确认解析失败的曲目，避免在 VIP/失效曲上反复请求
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
        setNotice('本页歌曲暂时都无法播放，请稍后再试');
        setPlaying(false);
        return;
      }

      setNotice('该曲暂不可播，已自动切换到下一首');
      // 小幅退避，避免连续请求打爆 /api/music/play（30/min）
      timer = window.setTimeout(() => {
        if (cancelled) return;
        setIndex(nextIndex);
        setCurrentTime(0);
        setDuration(0);
      }, FAILURE_BACKOFF_MS);
    })();

    // 手动切歌 / 暂停 / 卸载时取消尚未触发的跳歌或重试
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // retryNonce 仅用于触发 429 后的重新执行；index/tracks 决定下一首候选
  }, [playing, currentSongmid, currentSrc, index, tracks, retryNonce]);

  // 歌词异步拉取：按 songmid 缓存，播放时才请求。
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
        const res = await fetch(lyricEndpoint(lyricKey), { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { lyric?: string };
        if (cancelled) return;
        const lines = parseLrc(data.lyric ?? '');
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
      // 乐观更新 playing：UI 立即跟上新行高亮/图标，不靠异步 onPlay 反馈。
      // 如果随后 play() 拒绝（自动播放策略、跨域失败），effect 里的 catch 会回平。
      setPlaying(autoplay);
      setIndex(normalized);
      setCurrentTime(0);
      setDuration(0);
    },
    [tracks, index, syncPlayingFromMedia],
  );

  // 本地音频加载失败：自动跳到下一首。
  const handleAudioError = useCallback(() => {
    // 没有 currentSrc 时的 error 是切歌间隙主动 removeAttribute('src') + load() 触发的，
    // 并非真实播放失败；若在此 setPlaying(false)，会中断音源解析与自动跳歌。
    if (!currentSrc || tracks.length === 0) return;
    console.warn('[music] audio error', {
      code: audioRef.current?.error?.code,
      message: audioRef.current?.error?.message,
      src: currentSrc.slice(0, 72),
    });
    setPlaying(false);

    consecutiveFailuresRef.current += 1;
    if (consecutiveFailuresRef.current > tracks.length) {
      setNotice('连续多首播放失败，已暂停播放');
      return;
    }

    for (let step = 1; step <= tracks.length; step += 1) {
      const next = (index + step) % tracks.length;
      if (tracks[next]?.songmid) {
        setNotice('音源播放失败，已自动切换到下一首');
        switchTrack(next, true);
        return;
      }
    }
    setNotice('没有可播放的下一首');
  }, [currentSrc, index, tracks, switchTrack]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !hasTrack) return;
    console.info('[music] toggle 点击', { playing, hasSrc: Boolean(currentSrc), paused: audio.paused });
    // 以 playing（播放意图）而非 audio.paused 判断方向：音源解析期间 audio 尚未加载、
    // paused 恒为 true，但 UI 已显示为播放中，此时点击应是「暂停」而不是再次播放。
    if (!playing) {
      setPlaying(true);
      if (currentSrc) {
        pendingPlayRef.current = false;
        void audio.play().catch((error: unknown) => handlePlayRejected(audio, error));
      } else {
        // 音源尚未解析完：等 currentSrc 就绪后由 effect 自动触发播放
        pendingPlayRef.current = true;
      }
    } else {
      pendingPlayRef.current = false;
      setPlaying(false);
      audio.pause();
    }
  }, [hasTrack, currentSrc, playing, syncPlayingFromMedia, handlePlayRejected]);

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

    // 切到还没有音源的曲目：停掉上一首，避免继续播旧音频。
    if (!currentSrc) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return;
    }

    // src 由 JSX 绑定，属性变化时浏览器自己会结束旧请求并准备新源；
    // preload="none" 下只有 play() 才真正取流。这里不再补 load()——
    // 它会把刚发出的那段加载打断，在面板里表现为 net::ERR_ABORTED 的跨域音频请求。
    if (!pendingPlayRef.current) return;

    pendingPlayRef.current = false;
    console.info('[music] src 就绪，调用 audio.play()', { src: currentSrc.slice(0, 72) });
    void audio
      .play()
      .then(() => console.info('[music] audio.play() resolved'))
      .catch((error: unknown) => handlePlayRejected(audio, error));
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

  // 模式切换时直接同 audio.loop（single 下 ended 不会 fire，自动回到同一首）。
  // deps 里带上 currentSrc：列表初次异步拉到后才会渲染 audio，否则首次 mount
  // audioRef 仍为 null，loop 属性会遗漏。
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

  useEffect(() => {
    if (!listOpen) return;
    for (const track of tracks) {
      if (!track.cover) continue;
      const image = new Image();
      image.decoding = 'async';
      image.src = track.cover;
      void image.decode().catch(() => {});
    }
  }, [listOpen, tracks]);

  // 列表挂载时同步尺寸；滞回/窗口变化持续更新，供虚拟范围计算使用
  useLayoutEffect(() => {
    if (!listOpen) return;
    const el = listRef.current;
    if (!el) return;
    const sync = () => {
      const s = el.scrollTop;
      setViewportH(el.clientHeight);
      // 只在跨行边界时才 setState，避免 60fps 滞回下频繁 re-render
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

  // 打开列表或切歌时，手动将当前行滚到可视区（block:'nearest' 语义）。
  // 虚拟列表下目标行可能根本没挂载，scrollIntoView 会失效，必须直接算 scrollTop。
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
    ? '暂无音乐'
    : playing
      ? '暂停音乐'
      : '播放音乐';

  // 歌单虚拟滞回范围：上下各多渲 OVERSCAN 行做缓冲，viewportH 首次读取失败时退回 CSS max-h（420）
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
        // 不预先取流：未播放时不产生音乐 CDN 请求，播放时由 play() 触发加载。
        preload="none"
        onPlay={(event) => syncPlayingFromMedia(event.currentTarget)}
        onPlaying={(event) => syncPlayingFromMedia(event.currentTarget)}
        onPause={(event) => {
          // 切歌到无音源曲目时会主动 pause；这是加载间隙而非用户暂停，保留 playing=true
          // 才能继续解析并自动跳到可播曲目。
          if (!currentSrc) return;
          const media = event.currentTarget;
          window.requestAnimationFrame(() => syncPlayingFromMedia(media));
        }}
        onCanPlay={() => {
          consecutiveFailuresRef.current = 0;
        }}
        onEnded={() => {
          setPlaying(false);
          // 单曲循环走 audio.loop，不会 fire ended；这里只需处理 list / shuffle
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
          aria-label="同步歌词"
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
              <p className="py-8 text-center text-xs text-white/45">歌词加载中…</p>
            ) : lyricsStatus === 'error' ? (
              <p className="py-8 text-center text-xs text-white/45">歌词加载失败，请关闭后重试</p>
            ) : displayedLyrics.length === 0 ? (
              <p className="py-8 text-center text-xs text-white/45">这首歌暂时没有同步歌词</p>
            ) : (
              displayedLyrics.map((line, lineIndex) => (
                <button
                  key={`${line.time}-${lineIndex}`}
                  type="button"
                  data-active={lineIndex === activeLyricIndex ? 'true' : undefined}
                  aria-current={lineIndex === activeLyricIndex ? 'true' : undefined}
                  aria-label={`跳转到 ${Math.floor(line.time / 60)} 分 ${Math.floor(line.time % 60)} 秒：${line.text}`}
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
          aria-label="当前歌单"
          className={cn(
            'scrollbar-slim w-[280px] max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain rounded-xl',
            'border border-[color:var(--hairline)] bg-[#121720]/85 shadow-2xl backdrop-blur-md',
          )}
        >
          {/* 上下占位靠 ul 的 padding 实现，避免额外 spacer 节点；+4 对应原先的 py-1 内边距 */}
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
                            aria-label="会员歌曲"
                            className="inline-flex shrink-0 items-center rounded px-1 py-px text-[9px] font-semibold leading-none tracking-wide text-amber-300 ring-1 ring-inset ring-amber-400/30 bg-amber-400/15"
                          >
                            VIP
                          </span>
                        ) : track.fee === 'free' ? (
                          <span
                            aria-label="免费歌曲"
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
        aria-label={!hasTrack ? toggleLabel : playing ? `暂停 ${current.title}` : `播放 ${current.title}`}
        disabled={!hasTrack}
      >
        <span className="block max-w-[8.5rem] truncate text-xs font-semibold text-white/70">
          {hasTrack ? current.title : '暂无音乐'}
        </span>
        <span className="block max-w-[8.5rem] truncate text-[10px] leading-tight text-white/40">
          {hasTrack ? current.artist || '未知歌手' : '在线音乐加载中…'}
        </span>
      </button>

      <div
        className={cn(
          'flex items-center gap-0.5 overflow-hidden transition-[max-width,opacity,margin] duration-300 ease-out',
          // 7 颗 size-7 按钮 + 6 × gap-0.5 + pl-1 + border-l 共需≈209px，预留到 224px。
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
          label={listOpen ? '收起歌单' : '展开歌单'}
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
          aria-label={`播放模式：${MODE_LABEL[mode]}，点击切换`}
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
