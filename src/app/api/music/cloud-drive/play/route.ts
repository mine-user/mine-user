import { NextResponse } from 'next/server';

import {
  getMobileCloudConfiguration,
  getMobileCloudDownloadUrl,
  isValidMobileCloudSignature,
  MobileCloudError,
} from '@/features/music/server/mobile-cloud';
import { jsonError, rateLimited } from '@/lib/http/api-response';
import { resolveClientId } from '@/lib/http/client-ip';
import { mobileCloudPlayRateLimiter } from '@/lib/http/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const contentId = url.searchParams.get('contentId') ?? '';
  const signature = url.searchParams.get('signature') ?? '';

  let config: ReturnType<typeof getMobileCloudConfiguration>;
  try {
    config = getMobileCloudConfiguration();
  } catch (error) {
    logger.warn('[music] 移动云盘配置不完整', error);
    return jsonError(503, 'CLOUD_DRIVE_NOT_CONFIGURED', '移动云盘服务端配置不完整');
  }
  if (!config) {
    return jsonError(503, 'CLOUD_DRIVE_NOT_CONFIGURED', '移动云盘尚未配置');
  }

  if (!isValidMobileCloudSignature(config.secretKey, config.musicCatalogId, contentId, signature)) {
    return jsonError(403, 'INVALID_CLOUD_TRACK', '无效的移动云盘曲目');
  }

  const clientId = resolveClientId(request.headers) ?? 'unknown';
  const rateLimit = mobileCloudPlayRateLimiter.check(clientId);
  if (!rateLimit.allowed) return rateLimited(rateLimit, '播放请求过于频繁，请稍后再试');

  try {
    const downloadUrl = await getMobileCloudDownloadUrl(config, contentId);
    return NextResponse.redirect(downloadUrl, {
      status: 307,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    logger.warn('[music] 获取移动云盘播放地址失败', error);
    return jsonError(
      502,
      'CLOUD_DRIVE_PLAY_FAILED',
      error instanceof MobileCloudError ? error.message : '获取移动云盘播放地址失败',
    );
  }
}
