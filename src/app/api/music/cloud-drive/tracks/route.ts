import { NextResponse } from 'next/server';

import {
  getMobileCloudConfiguration,
  listMobileCloudMusic,
  MobileCloudError,
} from '@/features/music/server/mobile-cloud';
import { jsonError, rateLimited } from '@/lib/http/api-response';
import { resolveClientId } from '@/lib/http/client-ip';
import { mobileCloudListRateLimiter } from '@/lib/http/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const clientId = resolveClientId(request.headers) ?? 'unknown';
  const rateLimit = mobileCloudListRateLimiter.check(clientId);
  if (!rateLimit.allowed) return rateLimited(rateLimit, '歌单刷新过于频繁，请稍后再试');

  let config: ReturnType<typeof getMobileCloudConfiguration>;
  try {
    config = getMobileCloudConfiguration();
  } catch (error) {
    logger.warn('[music] 移动云盘配置不完整', error);
    return jsonError(503, 'CLOUD_DRIVE_NOT_CONFIGURED', '移动云盘服务端配置不完整');
  }

  if (!config) {
    return NextResponse.json(
      { configured: false, tracks: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const tracks = await listMobileCloudMusic(config);
    return NextResponse.json(
      {
        configured: true,
        tracks: tracks.map(({ title, artist, src }) => ({ title, artist, src })),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    logger.warn('[music] 读取移动云盘音乐失败', error);
    return jsonError(
      502,
      'CLOUD_DRIVE_REQUEST_FAILED',
      error instanceof MobileCloudError ? error.message : '读取移动云盘音乐失败，请稍后重试',
    );
  }
}
