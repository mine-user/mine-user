import { NextResponse } from 'next/server';

import { SITE_MUSIC } from '@/config/site';
import {
  getPlayUrl,
  QQMusicApiError,
  SONGMID_RE,
} from '@/features/music/server/qq-music-api';
import { jsonError, rateLimited } from '@/lib/http/api-response';
import { resolveClientId } from '@/lib/http/client-ip';
import { musicPlayRateLimiter } from '@/lib/http/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/** 解析单首歌曲的播放直链。按客户端限流，防止同源接口被当作打 QQ 上游的放大器。 */
export async function GET(request: Request) {
  const songmid = new URL(request.url).searchParams.get('songmid')?.trim();
  if (!songmid || !SONGMID_RE.test(songmid)) {
    return jsonError(400, 'BAD_REQUEST', '缺少或非法的 songmid');
  }

  const clientId = resolveClientId(request.headers) ?? `songmid:${songmid.slice(0, 12)}`;
  const rateLimit = musicPlayRateLimiter.check(clientId);
  if (!rateLimit.allowed) return rateLimited(rateLimit, '解析过于频繁，请稍后再试');

  try {
    const url = await getPlayUrl(songmid, SITE_MUSIC.quality);
    return NextResponse.json(
      { url },
      {
        headers: {
          'Cache-Control': 'public, max-age=1800, s-maxage=1800, stale-while-revalidate=86400',
        },
      },
    );
  } catch (error) {
    if (error instanceof QQMusicApiError) {
      // 「该曲在当前地区/账号下无可播放音源」是正常业务结果，不是网关故障：
      // 返回 200 + url:null，避免控制台把自动跳过刷成一片 502。
      // 负结果禁止缓存，否则切换 Cookie / 地区后仍会在 CDN 上被压住。
      if (error.code === 'NO_PLAY_URL') {
        return NextResponse.json(
          { url: null },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
      logger.warn('[music] 播放链接解析失败', { code: error.code, message: error.message });
      return jsonError(502, error.code, error.message);
    }
    logger.error('[music] 播放链接解析异常', error);
    return jsonError(502, 'UPSTREAM_FAILED', '播放链接解析失败');
  }
}
