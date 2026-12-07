import type { Metadata } from 'next';
import { headers } from 'next/headers';

import { PayPage } from '@/features/donate/pay-page';

export const metadata: Metadata = {
  title: '收银台',
  robots: { index: false, follow: false },
};

interface IPayRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PayRoute({ searchParams }: IPayRouteProps) {
  const [params, headerList] = await Promise.all([searchParams, headers()]);
  const read = (key: string) => {
    const value = params[key];
    return typeof value === 'string' ? value : undefined;
  };

  // 收银台总是以整页导航打开（扫码或站内跳转），服务端 UA 足够准确
  const userAgent = headerList.get('user-agent') ?? '';

  return (
    <PayPage
      token={read('t')}
      statusToken={read('s')}
      browserEnv={{
        isWechat: /MicroMessenger/i.test(userAgent),
        isAlipay: /AlipayClient/i.test(userAgent),
      }}
    />
  );
}
