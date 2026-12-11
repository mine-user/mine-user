import { NextResponse } from 'next/server';

import { getDonateChannelConfig, isWechatJsapiConfigured } from '@/features/donate/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({
    channels: getDonateChannelConfig(),
    wechatJsapi: isWechatJsapiConfigured(),
  });
}
