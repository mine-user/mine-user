import { z } from '@/vendor/zod/index.mjs';

import { DONATION_MAX_AMOUNT, DONATION_MIN_AMOUNT } from '@/config/site';

export const donateChannelSchema = z.enum(['alipay', 'wechat']);

export const createDonationSchema = z
  .object({
    channel: donateChannelSchema,
    amount: z.number().positive('金额必须大于 0'),
    mode: z.enum(['native', 'jsapi']).optional(),
  })
  .superRefine((value, ctx) => {
    const reject = (message: string) => {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['amount'], message });
    };

    // 支付宝 / 微信按人民币整数元校验
    if (!Number.isInteger(value.amount)) reject('金额必须为整数');
    if (value.amount < DONATION_MIN_AMOUNT) reject(`最低 ${DONATION_MIN_AMOUNT} 元`);
    if (value.amount > DONATION_MAX_AMOUNT) reject(`最高 ${DONATION_MAX_AMOUNT} 元`);
  });
