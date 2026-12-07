import { NextRequest, NextResponse } from 'next/server';

import { markDonationCancelled } from '@/features/donate/server/cancel';
import { resolveClientId } from '@/lib/http/client-ip';
import { donateStatusRateLimiter } from '@/lib/http/rate-limit';
import { jsonError, rateLimited } from '@/lib/http/api-response';

export const dynamic = 'force-dynamic';

/** 付款人离开收银台：尽力而为地通知服务端，让原设备的弹窗立即判定失败 */
export async function POST(request: NextRequest) {
  const token = new URL(request.url).searchParams.get('token')?.trim();
  if (!token) {
    return jsonError(400, 'BAD_REQUEST', '缺少支付码');
  }

  const clientId = resolveClientId(request.headers) ?? `cancel:${token.slice(0, 16)}`;
  const rateLimit = donateStatusRateLimiter.check(clientId);
  if (!rateLimit.allowed) return rateLimited(rateLimit, '操作过于频繁，请稍后再试');

  if (!markDonationCancelled(token)) {
    return jsonError(404, 'INVALID_ORDER', '支付码无效或已过期');
  }

  return new NextResponse(null, { status: 204 });
}
