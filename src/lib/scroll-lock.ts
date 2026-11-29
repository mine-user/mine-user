/**
 * 页面滚动锁（引用计数）。
 *
 * 修复记录：
 * 旧实现里，移动端菜单（Header）与搜索面板（Search）各自直接写
 * `document.body.style.overflow`，关闭时又都重置为 ""。
 * 两个浮层同时存在时，先关闭的那个会把另一个的锁一起解开，
 * 表现为「菜单关掉后背景还能滚」。
 * 现在改为模块级引用计数，最后一个持有者释放时才恢复原来的 overflow。
 */

let lockCount = 0;
let savedOverflow: string | null = null;

export function lockScroll(): void {
  if (typeof document === "undefined") return;
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
}

export function unlockScroll(): void {
  if (typeof document === "undefined") return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0 && savedOverflow !== null) {
    document.body.style.overflow = savedOverflow;
    savedOverflow = null;
  }
}
