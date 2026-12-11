/**
 * 整页跳转：支付回跳与微信授权等场景必须离开当前页面，
 * 临时 <a> 触发可同时兼容站内 API 路由与跨域收银台。
 */
export function navigateTo(url: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.rel = 'nofollow';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
