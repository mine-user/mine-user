/**
 * 深色模式（客户端）。
 *
 * 与 src/lib/theme-script.ts 的首屏脚本保持同一套语义：
 * - html.dark-mode 类 → 控制所有深色样式
 * - html[dark] 属性 → 供 CSS 选择器使用
 * - localStorage.theme → 记住用户选择
 * - --theme-color CSS 变量 → 同步浏览器地址栏 / PWA 主题色
 */

const DARK_CLASS = "dark-mode";
const DARK_ATTR = "dark";
const STORAGE_KEY = "theme";

export function isDarkTheme(): boolean {
  return document.documentElement.classList.contains(DARK_CLASS);
}

/** 把浏览器地址栏 / PWA 主题色同步成当前主题色（取自 CSS 变量，避免颜色重复维护）。 */
export function syncThemeColorMeta(): void {
  const color = getComputedStyle(document.documentElement)
    .getPropertyValue("--theme-color")
    .trim();
  if (!color) return;
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", color));
}

/** 应用主题并持久化用户选择。 */
export function applyTheme(dark: boolean): void {
  const root = document.documentElement;
  root.classList.toggle(DARK_CLASS, dark);
  if (dark) root.setAttribute(DARK_ATTR, "");
  else root.removeAttribute(DARK_ATTR);

  try {
    if (dark) localStorage.setItem(STORAGE_KEY, "dark");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 隐私模式下 localStorage 不可写，忽略即可（本次会话仍生效）
  }

  syncThemeColorMeta();
}
