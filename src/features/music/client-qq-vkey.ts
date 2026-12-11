/**
 * 浏览器端 QQ 播放链接解析（JSONP 兜底）。
 *
 * 为什么需要它：同源 /api/music/play 由 Vercel 服务端发起，海外机房 IP 受 QQ 版权/风控
 * 限制，大量曲目返回空 purl（result=104003）。改为浏览器 <script> JSONP 直连
 * u.y.qq.com，请求会带上访客自己的网络出口 IP，大陆访客可正常解析免费曲目。
 *
 * 仅在同源接口失败后调用；不接触 QQ_MUSIC_COOKIE（浏览器始终是游客身份）。
 * CSP 需在 script-src 放行 https://u.y.qq.com（见 src/config/site/pwa.ts）。
 */
import type { MusicQuality } from '@/config/site/music';

const U_BASE = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
const PLAY_SIGN = 'zzannc1o6o9b4i971602f3554385022046ab796512b7012';
const TIMEOUT_MS = 8000;

const FILE_PREFIX: Record<MusicQuality, { prefix: string; ext: string }> = {
  m4a: { prefix: 'C400', ext: '.m4a' },
  '128': { prefix: 'M500', ext: '.mp3' },
  '320': { prefix: 'M800', ext: '.mp3' },
  ape: { prefix: 'A000', ext: '.ape' },
  flac: { prefix: 'F000', ext: '.flac' },
};

function randomGuid(): string {
  return String(Math.floor(Math.random() * 1_000_000_000)).padStart(10, '0');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 从 JSONP 响应里取 sip 与目标歌曲的 purl；结构与服务端一致，做最小防御 */
function extractPurl(data: unknown, songmid: string): { sip: string; purl: string } {
  if (!isRecord(data)) return { sip: '', purl: '' };
  const req0 = isRecord(data.req_0) ? data.req_0 : undefined;
  const payload = req0 && isRecord(req0.data) ? req0.data : undefined;
  if (!payload) return { sip: '', purl: '' };

  const sipList = Array.isArray(payload.sip)
    ? payload.sip.filter((item): item is string => typeof item === 'string')
    : [];
  const sip = sipList.find((item) => !item.startsWith('http://ws')) || sipList[0] || '';

  let purl = '';
  const list = payload.midurlinfo;
  if (Array.isArray(list)) {
    for (const entry of list) {
      if (isRecord(entry) && entry.songmid === songmid && typeof entry.purl === 'string') {
        purl = entry.purl;
        break;
      }
    }
  }
  return { sip, purl };
}

function normalizeUrl(sip: string, purl: string): string {
  const domain = sip || 'https://dl.stream.qqmusic.qq.com/';
  let url = `${domain}${purl}`;
  if (url.startsWith('http://')) url = `https://${url.slice(7)}`;
  return url;
}

/**
 * 用 JSONP 解析播放直链。失败（网络错误、超时、VIP/下架导致 purl 为空）时 reject，
 * 由调用方决定跳过该曲或提示。
 */
export function resolvePlayUrlViaJsonp(
  songmid: string,
  quality: MusicQuality = '128',
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('JSONP 仅在浏览器可用'));
      return;
    }

    const callbackName = `__qqMusicVkey_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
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

    const timer = window.setTimeout(() => {
      finish(() => reject(new Error('QQ 解析超时')));
    }, TIMEOUT_MS);

    (window as unknown as Record<string, unknown>)[callbackName] = (data: unknown) => {
      const { sip, purl } = extractPurl(data, songmid);
      if (!purl) {
        finish(() => reject(new Error('暂无播放链接')));
        return;
      }
      const url = normalizeUrl(sip, purl);
      finish(() => resolve(url));
    };

    script.onerror = () => {
      finish(() => reject(new Error('QQ 解析请求失败')));
    };

    const { prefix, ext } = FILE_PREFIX[quality] ?? FILE_PREFIX['128'];
    const guid = randomGuid();
    const filename = `${prefix}${songmid}${songmid}${ext}`;
    const payload = {
      req_0: {
        module: 'vkey.GetVkeyServer',
        method: 'CgiGetVkey',
        param: {
          filename: [filename],
          guid,
          songmid: [songmid],
          songtype: [0],
          uin: '0',
          loginflag: 1,
          platform: '20',
        },
      },
      loginUin: '0',
      comm: { uin: '0', format: 'json', ct: 24, cv: 0 },
    };

    const query = new URLSearchParams({
      g_tk: '1124214810',
      loginUin: '0',
      hostUin: '0',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      notice: '0',
      platform: 'yqq.json',
      needNewCode: '0',
      format: 'json',
      sign: PLAY_SIGN,
      data: JSON.stringify(payload),
      callback: callbackName,
    });

    script.src = `${U_BASE}?${query.toString()}`;
    script.async = true;
    document.head.appendChild(script);
  });
}
