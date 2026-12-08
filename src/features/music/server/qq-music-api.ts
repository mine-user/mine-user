/**
 * QQ 音乐上游直连客户端（复刻 rain120/qq-music-api 的转发逻辑，内嵌进项目，无需单独部署）。
 *
 * 只在服务端调用：浏览器受页面 CSP `connect-src 'self'` 限制，只能请求同源 `/api/music/*`，
 * 由这些函数代打 QQ 官方接口；拿到的音频直链再交给浏览器直连 QQ CDN（media-src 允许 https:）。
 *
 * 上游三条链路：
 *  - 歌单详情：https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg
 *  - 播放链接：https://u.y.qq.com/cgi-bin/musicu.fcg（vkey.GetVkeyServer / CgiGetVkey）
 *  - 歌词：    https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg（返回 base64）
 */
import type { MusicQuality, MusicTrack } from '@/config/site/music';

const C_BASE = 'https://c.y.qq.com';
const U_BASE = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
const PLAY_SIGN = 'zzannc1o6o9b4i971602f3554385022046ab796512b7012';
const C_REFERER = 'https://c.y.qq.com/';
const U_REFERER = 'https://y.qq.com/portal/player.html';

/** 浏览器 UA：QQ 上游会拒绝缺 UA 的请求 */
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** songmid 格式校验：6 位以上字母数字 */
export const SONGMID_RE = /^[0-9a-zA-Z]{6,}$/;
/** 歌单 disstid 格式校验：5 位以上数字 */
export const DISSTID_RE = /^\d{5,}$/;

export class QQMusicApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'QQMusicApiError';
    this.code = code;
  }
}

function getCookie(): string {
  return process.env.QQ_MUSIC_COOKIE?.trim() ?? '';
}

/** 从 Cookie 里取 uin，取不到回退 '0'（游客） */
function getUin(): string {
  return getCookie().match(/(?:^|;\s*)uin=(\d+)/)?.[1] ?? '0';
}

/** 随机 10 位 guid，与官方客户端行为一致 */
function getGuid(): string {
  return String(Math.floor(Math.random() * 1_000_000_000)).padStart(10, '0');
}

/** QQ 各接口共用的查询参数（loginUin 取当前 Cookie 的 uin） */
function commonParams(): Record<string, string | number> {
  return {
    g_tk: 1124214810,
    loginUin: getUin(),
    hostUin: 0,
    inCharset: 'utf8',
    outCharset: 'utf-8',
    notice: 0,
    platform: 'yqq.json',
    needNewCode: 0,
  };
}

/**
 * 打 QQ 上游。不使用 Next 数据缓存（cache: 'no-store'），缓存交给路由响应的
 * Cache-Control 头在边缘层完成，避免 vkey 等有时效的数据被 Next 缓存过期。
 */
async function fetchQQ(
  base: string,
  upstream: string,
  params: Record<string, unknown>,
  referer: string,
): Promise<unknown> {
  const url = new URL(upstream, base);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    url.searchParams.set(key, String(value));
  }
  const cookie = getCookie();
  const res = await fetch(url.toString(), {
    headers: {
      referer,
      'user-agent': UA,
      accept: 'application/json, text/plain, */*',
      ...(cookie ? { cookie } : {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new QQMusicApiError('UPSTREAM_FAILED', `上游请求失败：${res.status}`);
  }
  return res.json() as Promise<unknown>;
}

/* ── 防御式解析：QQ 的 new_format 字段会漂移，不依赖固定路径，递归搜刮 ── */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickStr(obj: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/** 取对象里第一个存在的数字字段（兼容 new_format 字段重命名/别名漂移） */
function pickNum(obj: Record<string, unknown>, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number') return value;
  }
  return undefined;
}

/** 递归收集所有「含有指定键」的普通对象，应对 new_format 嵌套漂移 */
function findObjectsByKey(root: unknown, key: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const seen = new Set<unknown>();
  const walk = (node: unknown) => {
    if (node === null || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (isPlainObject(node)) {
      if (key in node) out.push(node);
      for (const value of Object.values(node)) walk(value);
    }
  };
  walk(root);
  return out;
}

function findStringArray(root: unknown, key: string): string[] {
  for (const obj of findObjectsByKey(root, key)) {
    const value = obj[key];
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      return value as string[];
    }
  }
  return [];
}

const coverUrl = (albummid: string) =>
  `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albummid}.jpg?max_age=2592000`;

/**
 * 从歌单响应里提取所有曲目：直接遍历 songlist 数组（cdlist[].songlist），
 * 并兼容 new_format 的字段重命名（songmid→mid、songname→name、album 从字符串变为对象）。
 * 不直接全树搜 mid，否则会误命中 singer/album 里的 mid 字段。
 */
function extractTracks(root: unknown): MusicTrack[] {
  const tracks: MusicTrack[] = [];
  const seen = new Set<string>();

  const songs: Record<string, unknown>[] = [];
  for (const obj of findObjectsByKey(root, 'songlist')) {
    const value = obj.songlist;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (isPlainObject(item)) songs.push(item);
      }
    }
  }

  for (const song of songs) {
    const songmid = pickStr(song, ['songmid', 'mid']);
    if (!songmid || seen.has(songmid)) continue;
    const title = pickStr(song, ['songname', 'song_name', 'name', 'title']);
    if (!title) continue;

    let artist: string | undefined;
    const singer = song.singer;
    if (Array.isArray(singer)) {
      const names = singer
        .map((item) =>
          isPlainObject(item) ? pickStr(item, ['name', 'title']) : typeof item === 'string' ? item : undefined,
        )
        .filter((name): name is string => Boolean(name));
      artist = names.length ? names.join(' / ') : undefined;
    }

    // 旧格式：albummid/albumname 是字符串；新格式：album 是含 mid/name 的对象
    const albumObj = isPlainObject(song.album) ? song.album : undefined;
    const albummid =
      pickStr(song, ['albummid']) ?? (albumObj ? pickStr(albumObj, ['mid', 'albummid']) : undefined);
    const album =
      pickStr(song, ['albumname', 'album_name']) ?? (albumObj ? pickStr(albumObj, ['name', 'title']) : undefined);

    // 付费类型：pay.pay_play === 1 表示需会员才能播放（实测与 vkey 返回空 purl 完全吻合）
    const payObj = isPlainObject(song.pay) ? song.pay : undefined;
    const payPlay = payObj ? pickNum(payObj, ['pay_play', 'payplay']) : undefined;
    const fee: 'vip' | 'free' = payPlay === 1 ? 'vip' : 'free';

    tracks.push({
      songmid,
      title,
      fee,
      ...(artist ? { artist } : {}),
      ...(albummid ? { cover: coverUrl(albummid) } : {}),
      ...(album ? { album } : {}),
    });
    seen.add(songmid);
  }
  return tracks;
}

/** 拉取歌单详情，返回曲目列表（songmid / 标题 / 歌手 / 封面） */
export async function getPlaylistTracks(disstid: string): Promise<MusicTrack[]> {
  const data = await fetchQQ(
    C_BASE,
    '/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg',
    {
      ...commonParams(),
      disstid,
      format: 'json',
      outCharset: 'utf-8',
      type: 1,
      json: 1,
      utf8: 1,
      onlysong: 0,
      new_format: 1,
    },
    C_REFERER,
  );
  const tracks = extractTracks(data);
  if (tracks.length === 0) {
    throw new QQMusicApiError('EMPTY_PLAYLIST', '歌单为空或解析失败');
  }
  return tracks;
}

const FILE_TYPE: Record<MusicQuality, { s: string; e: string }> = {
  m4a: { s: 'C400', e: '.m4a' },
  '128': { s: 'M500', e: '.mp3' },
  '320': { s: 'M800', e: '.mp3' },
  ape: { s: 'A000', e: '.ape' },
  flac: { s: 'F000', e: '.flac' },
};

/** 解析单首歌曲的播放直链。返回空串表示该音质无可用链接（VIP / 下架）。 */
export async function getPlayUrl(songmid: string, quality: MusicQuality = '128'): Promise<string> {
  const info = FILE_TYPE[quality] ?? FILE_TYPE['128'];
  const uin = getUin();
  const guid = getGuid();
  const filename = `${info.s}${songmid}${songmid}${info.e}`;

  const payload = {
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        filename: [filename],
        guid,
        songmid: [songmid],
        songtype: [0],
        uin,
        loginflag: 1,
        platform: '20',
      },
    },
    loginUin: uin,
    comm: { uin, format: 'json', ct: 24, cv: 0 },
  };

  const data = await fetchQQ(
    U_BASE,
    '',
    {
      ...commonParams(),
      format: 'json',
      sign: PLAY_SIGN,
      data: JSON.stringify(payload),
    },
    U_REFERER,
  );

  // sip 里 http://ws 开头的是备用低质域名，优先取其它
  const sip = findStringArray(data, 'sip');
  const domain = sip.find((item) => !item.startsWith('http://ws')) || sip[0] || '';

  let purl = '';
  for (const obj of findObjectsByKey(data, 'midurlinfo')) {
    const list = (obj as Record<string, unknown>).midurlinfo;
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!isPlainObject(entry)) continue;
      if (entry.songmid === songmid && typeof entry.purl === 'string') {
        purl = entry.purl;
        break;
      }
    }
    if (purl) break;
  }

  if (!purl) {
    throw new QQMusicApiError('NO_PLAY_URL', '暂无播放链接');
  }
  return normalizePlayUrl(`${domain}${purl}`);
}

/**
 * 【临时诊断】与 getPlayUrl 走完全相同的上游请求，但不抛错，直接返回 QQ 原始响应与解析字段，
 * 用于排查 Vercel 机房 IP 被 QQ vkey 接口区别对待的问题。排查结束后删除。
 */
export async function getPlayUrlDebug(songmid: string, quality: MusicQuality = '128') {
  const info = FILE_TYPE[quality] ?? FILE_TYPE['128'];
  const uin = getUin();
  const guid = getGuid();
  const filename = `${info.s}${songmid}${songmid}${info.e}`;
  const payload = {
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        filename: [filename],
        guid,
        songmid: [songmid],
        songtype: [0],
        uin,
        loginflag: 1,
        platform: '20',
      },
    },
    loginUin: uin,
    comm: { uin, format: 'json', ct: 24, cv: 0 },
  };
  const params = { ...commonParams(), format: 'json', sign: PLAY_SIGN, data: JSON.stringify(payload) };
  const data = await fetchQQ(U_BASE, '', params, U_REFERER);
  const sip = findStringArray(data, 'sip');
  const domain = sip.find((item) => !item.startsWith('http://ws')) || sip[0] || '';
  const midurlinfo: unknown[] = [];
  for (const obj of findObjectsByKey(data, 'midurlinfo')) {
    const list = (obj as Record<string, unknown>).midurlinfo;
    if (Array.isArray(list)) midurlinfo.push(...list);
  }
  const entry = midurlinfo.find(
    (e) => isPlainObject(e) && e.songmid === songmid,
  ) as Record<string, unknown> | undefined;
  const root = isPlainObject(data) ? data : {};
  const req0 = isPlainObject(root.req_0) ? root.req_0 : {};
  return {
    songmid,
    quality,
    uin,
    guid,
    filename,
    http: { topCode: root.code, topSubcode: root.subcode, login: root.login },
    req0: { code: req0.code, dataKeys: isPlainObject(req0.data) ? Object.keys(req0.data) : [] },
    sip,
    domain,
    entry: entry
      ? {
          songmid: entry.songmid,
          subcode: entry.subcode,
          result: entry.result,
          errtype: entry.errtype,
          filename: entry.filename,
          purlEmpty: !entry.purl,
        }
      : null,
    finalUrl: entry?.purl ? normalizePlayUrl(`${domain}${entry.purl}`) : '',
  };
}

/** http 升 https；相对路径（/M500...）补全 dl.stream.qqmusic.qq.com 域名 */
function normalizePlayUrl(input: string): string {
  let url = input.trim();
  if (url.startsWith('http://')) url = `https://${url.slice(7)}`;
  if (/^\/[MAF]\d+/.test(url)) url = `https://dl.stream.qqmusic.qq.com${url}`;
  return url;
}

/** 拉取歌词并解码 base64，返回 LRC 原文；无歌词返回空串 */
export async function getLyric(songmid: string): Promise<string> {
  const data = await fetchQQ(
    C_BASE,
    '/lyric/fcgi-bin/fcg_query_lyric_new.fcg',
    {
      ...commonParams(),
      songmid,
      format: 'json',
      outCharset: 'utf-8',
      pcachetime: Date.now(),
    },
    C_REFERER,
  );
  const lyricBase64 = isPlainObject(data) ? pickStr(data, ['lyric']) : undefined;
  if (!lyricBase64) return '';
  try {
    return Buffer.from(lyricBase64, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}
