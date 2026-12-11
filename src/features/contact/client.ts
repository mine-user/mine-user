import type { ContactInput } from './schema';
import type { ContactResponse } from './types';

export class ContactError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ContactError';
  }
}

export async function sendContact(_input: ContactInput): Promise<ContactResponse> {
  // 留言需要服务端（SMTP/Webhook 通知与防刷限流）；GitHub Pages 为纯静态托管，
  // 直接抛出明确错误，由弹窗展示，而不是发出注定 404 的请求。
  throw new ContactError(
    '留言功能需要服务端支持，GitHub Pages 版暂不提供，请通过页脚的其他渠道联系',
    0,
    'STATIC_HOST',
  );
}
