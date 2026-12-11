/**
 * 浏览器端 QQ 音乐 JSONP 客户端（歌词在线获取）。
 *
 * Pages（静态托管）没有服务端代理，歌词走 JSONP 直连 QQ 在线获取、不预生成。
 * 接口选型（2026-12 实测，模拟 github.io Referer）：
 *  - u.y.qq.com/cgi-bin/musicu.fcg 的 music.musichallSong.PlayLyricInfo：
 *    ✅ 对 github.io Referer 宽松，游客可拉歌词（base64 LRC）；
 *  - c.y.qq.com 的 fcg_query_lyric_new.fcg：❌ invalid referer；
 *  - 歌单/播放 vkey：❌ 游客与 Referer 均被拒（歌单快照见 music-snapshot.yml）。
 *
 * JSONP 由访客浏览器发起，无法携带服务端 QQ_MUSIC_COOKIE —— 涉及
 * 账号权益的拉取（VIP 音源等）只能在 Actions 构建期做快照。
 * CSP 需在 script-src 放行 https://u.y.qq.com（见 src/config/site/pwa.ts）。
 */

const U_BASE = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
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

/** 歌词在线获取：musicu.fcg 的 PlayLyricInfo 模块（实测对 github.io Referer 宽松）。
 * 返回 LRC 原文（与服务端 /api/music/lyric 数据结构一致）；无歌词返回空串。
 * 注意回调名不要用下划线开头：部分 QQ 接口会剥掉回调名的下划线导致
 * ReferenceError（musicu.fcg 实测会原样返回，这里统一用字母开头防患）。
 */
export async function fetchLyricViaJsonp(songmid: string): Promise<string> {
  const callbackName = `qqMusicLyric_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const payload = {
    req_1: {
      module: 'music.musichallSong.PlayLyricInfo',
      method: 'GetPlayLyricInfo',
      param: { songMID: songmid },
    },
  };
  const params = new URLSearchParams({
    format: 'jsonp',
    outCharset: 'utf-8',
    notice: '0',
    platform: 'yqq.json',
    needNewCode: '0',
    data: JSON.stringify(payload),
  });
  const data = await jsonpRequest(`${U_BASE}?${params.toString()}`, callbackName);

  const req = isRecord(data) && isRecord(data.req_1) ? data.req_1 : undefined;
  const lyricBase64 = req?.code === 0 && isRecord(req.data) ? pickStr(req.data, ['lyric']) : undefined;
  if (!lyricBase64) return '';
  try {
    return decodeBase64Utf8(lyricBase64);
  } catch {
    return '';
  }
}
