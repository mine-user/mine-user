import { verifyOrderToken } from './token';

/**
 * 收银台取消记录。
 *
 * 订单本身仍是无状态令牌，这里只在进程内记下「付款人已离开收银台」，
 * 供原设备的弹窗轮询时立即结束等待。记录随令牌过期自动失效，
 * 多实例部署下不共享（与限流器相同的取舍），最终仍以支付网关状态为准。
 */
type CancelStore = Map<string, number>;

const globalStore = globalThis as typeof globalThis & {
  __donationCancelledOrders?: CancelStore;
};

function getStore(): CancelStore {
  globalStore.__donationCancelledOrders ??= new Map();
  return globalStore.__donationCancelledOrders;
}

/** 记录意图令牌已放弃；渠道绑定令牌不允许取消 */
export function markDonationCancelled(token: string): boolean {
  const payload = verifyOrderToken(token);
  if (!payload || payload.channel) return false;

  const now = Date.now();
  const store = getStore();
  if (store.size > 1_000) {
    for (const [orderId, expiresAt] of store) {
      if (expiresAt <= now) store.delete(orderId);
    }
  }
  store.set(payload.orderId, payload.expiresAt * 1000);
  return true;
}

/** 是否已被付款人主动放弃；过期记录顺手清理 */
export function isDonationCancelled(orderId: string): boolean {
  const store = getStore();
  const expiresAt = store.get(orderId);
  if (expiresAt === undefined) return false;
  if (expiresAt <= Date.now()) {
    store.delete(orderId);
    return false;
  }
  return true;
}
