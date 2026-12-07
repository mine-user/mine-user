import { NextRequest, NextResponse } from 'next/server';

import { createDonationIntentSchema } from '@/features/donate/schema';
import {
  createDonationIntent,
  DonationGatewayError,
  readDonationIntent,
} from '@/features/donate/server';
import { resolveClientId } from '@/lib/http/client-ip';
import { donateCreateRateLimiter, donateStatusRateLimiter } from '@/lib/http/rate-limit';
import { jsonError, rateLimited, readJsonBody } from '@/lib/http/api-response';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 2 * 1024;

function donationErrorResponse(error: DonationGatewayError) {
  const status =
    error.code === 'GATEWAY_NOT_CONFIGURED' ? 503 : error.code === 'INVALID_ORDER' ? 404 : 502;
  return jsonError(status, error.code, error.message);
}

/** 创建聚合下单意图：只签名金额，二维码由前端生成 */
export async function POST(request: NextRequest) {
  const clientId = resolveClientId(request.headers);
  if (clientId) {
    const rateLimit = donateCreateRateLimiter.check(clientId);
    if (!rateLimit.allowed) return rateLimited(rateLimit, '下单过于频繁，请稍后再试');
  }

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body.ok) return body.response;

  const parsed = createDonationIntentSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, 'BAD_REQUEST', parsed.error.issues[0]?.message ?? '支付参数不合法');
  }

  try {
    return NextResponse.json(createDonationIntent(parsed.data), { status: 201 });
  } catch (error) {
    if (error instanceof DonationGatewayError) {
      logger.warn('[donate] 创建支付码失败', { code: error.code, message: error.message });
      return donationErrorResponse(error);
    }
    logger.error('[donate] 创建支付码异常', error);
    return jsonError(502, 'GATEWAY_FAILED', '生成支付码失败，请稍后重试');
  }
}

/** 收银台读取意图信息（金额、有效期），只校验签名 */
export async function GET(request: NextRequest) {
  const token = new URL(request.url).searchParams.get('token')?.trim();
  if (!token) {
    return jsonError(400, 'BAD_REQUEST', '缺少支付码');
  }

  const clientId = resolveClientId(request.headers) ?? `token:${token.slice(0, 16)}`;
  const rateLimit = donateStatusRateLimiter.check(clientId);
  if (!rateLimit.allowed) return rateLimited(rateLimit, '查询过于频繁，请稍后再试');

  try {
    return NextResponse.json(readDonationIntent(token));
  } catch (error) {
    if (error instanceof DonationGatewayError) {
      return donationErrorResponse(error);
    }
    logger.error('[donate] 读取支付码异常', error);
    return jsonError(502, 'GATEWAY_FAILED', '读取支付码失败，请稍后重试');
  }
}
