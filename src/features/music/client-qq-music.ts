/**
 * 浏览器端 QQ 音乐 JSONP 客户端（歌单 / 歌词在线获取）。
 *
 * GitHub Pages 是纯静态托管，没有服务端代理；与 client-qq-vkey.ts 的播放地址
 * 解析一样，这里用 <script> JSONP 直连 QQ 接口在线获取，不依赖任何预生成数据：
 *  - 歌单：https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg
 *  - 歌词：https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg（base64）
 *
 * 游客身份直连（不接触 QQ_MUSIC_COOKIE —— 服务端 Cookie 无法注入由浏览器
 * 发起的 JSONP 请求）；公开歌单与歌词即可获取，VIP 曲目无播放音源由播放器
 * 自动跳过。CSP 需在 script-src 放行 https://c.y.qq.com（见 src/config/site/pwa.ts）。
 */
import type { MusicTrack } from '@/config/site/music';

const C_BASE = 'https://c.y.qq.com';
const TIMEOUT_MS = 8000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickStr(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value) return value;
  }
  return undefined;
}

/** JSONP 通用加载：注入 <script src=...&callback=名>，回调挂 window，超时 reject */
function jsonpRequest(url: string, callbackName: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('JSONP 仅在浏览器可用'));
      return;
    }

    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      delete (window as unknown as Record<string, unknown>)[callbackName];
      script.remove();
    };
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };
    const timer = window.setTimeout(() => finish(() => reject(new Error('QQ 请求超时'))), TIMEOUT_MS);

    (window as unknown as Record<string, unknown>)[callbackName] = (data: unknown) => {
      finish(() => resolve(data));
    };
    script.onerror = () => finish(() => reject(new Error('QQ 请求失败')));
    script.src = `${url}&callback=${encodeURIComponent(callbackName)}`;
    script.async = true;
    document.head.appendChild(script);
  });
}

/** base64 → UTF-8 文本（歌词上游是 base64 编码的 LRC 原文） */
function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

/** 单曲映射：字段与服务端 extractTracks 对齐（含新旧格式兼容） */
function mapTrack(song: Record<string, unknown>): MusicTrack | null {
  const songmid = pickStr(song, ['songmid', 'mid']);
  const title = pickStr(song, ['songname', 'song_name', 'name', 'title']);
  if (!songmid || !title) return null;

  const singer = song.singer;
  const artist = Array.isArray(singer)
    ? singer
        .map((item) =>
          isRecord(item) ? pickStr(item, ['name', 'title']) : typeof item === 'string' ? item : undefined,
        )
        .filter((name): name is string => Boolean(name))
        .join(' / ')
    : undefined;

  // 旧格式 albummid/albumname 是字符串；新格式 album 是含 mid/name 的对象
  const albumObj = isRecord(song.album) ? song.album : undefined;
  const albummid =
    pickStr(song, ['albummid']) ?? (albumObj ? pickStr(albumObj, ['mid', 'albummid']) : undefined);
  const album =
    pickStr(song, ['albumname', 'album_name']) ??
    (albumObj ? pickStr(albumObj, ['name', 'albumname']) : undefined);

  // pay.pay_play === 1 表示需会员播放（与服务端语义一致），读不到时归为免费
  const pay = isRecord(song.pay) ? song.pay : undefined;
  const fee: MusicTrack['fee'] = pay && pay.pay_play === 1 ? 'vip' : 'free';

  return {
    songmid,
    title,
    ...(artist ? { artist } : {}),
    ...(album ? { album } : {}),
    ...(albummid
      ? {
          cover: `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albummid}.jpg?max_age=2592000`,
        }
      : {}),
    fee,
  };
}

/** 歌单在线获取：返回曲目列表（与服务端 /api/music/playlist 数据结构一致） */
export async function fetchPlaylistViaJsonp(disstid: string): Promise<MusicTrack[]> {
  const callbackName = `__qqMusicPlaylist_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const params = new URLSearchParams({
    disstid,
    format: 'jsonp',
    outCharset: 'utf-8',
    type: '1',
    json: '1',
    utf8: '1',
    onlysong: '0',
    new_format: '1',
    g_tk: '1124214810',
    loginUin: '0',
    hostUin: '0',
    notice: '0',
    platform: 'yqq.json',
    needNewCode: '0',
  });
  const data = await jsonpRequest(
    `${C_BASE}/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?${params.toString()}`,
    callbackName,
  );

  const cdlist = isRecord(data) && Array.isArray(data.cdlist) ? data.cdlist : [];
  const cd = cdlist.find((item) => isRecord(item));
  const songlist = cd && isRecord(cd) && Array.isArray(cd.tracklist) ? cd.tracklist : [];
  const tracks = songlist
    .filter(isRecord)
    .map(mapTrack)
    .filter((track): track is MusicTrack => track !== null);
  if (tracks.length === 0) throw new Error('歌单为空或解析失败');
  return tracks;
}

/** 歌词在线获取：返回 LRC 原文（与服务端 /api/music/lyric 数据结构一致）；无歌词返回空串 */
export async function fetchLyricViaJsonp(songmid: string): Promise<string> {
  const callbackName = `__qqMusicLyric_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const params = new URLSearchParams({
    songmid,
    format: 'jsonp',
    outCharset: 'utf-8',
    pcachetime: String(Date.now()),
    g_tk: '1124214810',
    loginUin: '0',
    hostUin: '0',
    notice: '0',
    platform: 'yqq.json',
    needNewCode: '0',
  });
  const data = await jsonpRequest(
    `${C_BASE}/lyric/fcgi-bin/fcg_query_lyric_new.fcg?${params.toString()}`,
    callbackName,
  );

  const lyricBase64 = isRecord(data) ? pickStr(data, ['lyric']) : undefined;
  if (!lyricBase64) return '';
  try {
    return decodeBase64Utf8(lyricBase64);
  } catch {
    return '';
  }
}
