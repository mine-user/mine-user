import type { ContactInput } from './schema';
import type { ApiErrorBody, ContactResponse } from './types';
import { STATIC_API_PREFIX } from '@/config/site';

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

export async function sendContact(input: ContactInput): Promise<ContactResponse> {
  // GitHub Pages 静态托管对任何 POST 一律返回 405（即使路径不存在）。
  // Pages 环境直接短路抛出明确错误：不发注定失败的请求（控制台不再出现
  // 405 报错），联系弹窗的错误态会把 message 展示给访客。
  if (STATIC_API_PREFIX) {
    throw new ContactError('留言功能仅在主站可用，请访问正式站点', 503, 'STATIC_HOST');
  }

  const response = await fetch('/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (data as ApiErrorBody | null)?.error;
    throw new ContactError(
      error?.message ?? '提交失败，请稍后重试',
      response.status,
      error?.code,
    );
  }

  return data as ContactResponse;
}
