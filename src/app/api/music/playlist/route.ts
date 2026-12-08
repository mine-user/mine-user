import { NextResponse } from 'next/server';

import { SITE_MUSIC } from '@/config/site';
import { DISSTID_RE, getPlaylistTracks, QQMusicApiError } from '@/features/music/server/qq-music-api';
import { jsonError } from '@/lib/http/api-response';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/** 歌单曲目列表：songmid / 标题 / 歌手 / 封面。浏览器按需调用，结果在边缘缓存 1 小时。 */
export async function GET() {
  if (!SITE_MUSIC.enabled) {
    return jsonError(404, 'MUSIC_DISABLED', '音乐功能未启用');
  }
  if (!DISSTID_RE.test(SITE_MUSIC.playlistId)) {
    return jsonError(500, 'BAD_CONFIG', '歌单 ID 配置无效');
  }

  try {
    const tracks = await getPlaylistTracks(SITE_MUSIC.playlistId);
    return NextResponse.json(tracks, {
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (error) {
    if (error instanceof QQMusicApiError) {
      logger.warn('[music] 歌单拉取失败', { code: error.code, message: error.message });
      return jsonError(502, error.code, error.message);
    }
    logger.error('[music] 歌单拉取异常', error);
    return jsonError(502, 'UPSTREAM_FAILED', '歌单加载失败，请稍后重试');
  }
}
