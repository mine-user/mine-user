import { defineConfig, presetAttributify, presetUno } from "unocss";

/**
 * UnoCSS 配置。
 *
 * 工具类层（@unocss：preflights + default）由 @unocss/postcss 在构建期处理，
 * 供 EmptyState 等组件的原子类使用；
 * Menca 主题的完整样式（令牌 / 网格 / 组件 / 关键帧 / 排版 / hljs / 响应式 / 深色）
 * 保留在 src/styles/uno.css 中，两者由 Rsbuild 的 tools.postcss 统一串联。
 *
 * 颜色一律指向 CSS 变量（src/styles/uno.css 的 :root 令牌），
 * 浅色 / 深色切换自动生效，避免在 TS 与 CSS 两处重复维护色值。
 */
export default defineConfig({
  presets: [presetUno(), presetAttributify()],
  theme: {
    colors: {
      brand: "var(--brand-color)",
      "brand-hover": "#4f31c7",
      white: "#fff",
      "light-gray": "var(--light-gray)",
      "light-blue": "var(--light-blue)",
      "blue-gray": "var(--blue-gray)",
      gray: "var(--gray)",
      dark: "var(--dark)",
      "dark-blue": "#1e2740",
      bg: "var(--background-color)",
      "bg-alt": "var(--background-alt-color)",
      text: "var(--text-color)",
      "text-alt": "var(--text-alt-color)",
      heading: "var(--heading-font-color)",
      link: "var(--link-color)",
      "link-hover": "var(--link-color-hover)",
      border: "var(--border-color)",
      th: "var(--th-color)",
      tr: "var(--tr-color)",
    },
    fontFamily: {
      // 全站统一使用抖音美好体（Douyin Sans Bold），见 src/styles/fonts.css。
      // 后续字体仅作缺字兜底：该字体覆盖站点实际用字的 100%。
      sans: [
        "Douyin Sans",
        "PingFang SC",
        "Microsoft YaHei",
        "Noto Sans SC",
        "system-ui",
        "-apple-system",
        "Helvetica Neue",
        "Arial",
        "sans-serif",
      ],
    },
    // 与 Menca 原始断点对齐（移动端优先的 min-width，对应原始 max-width 体系）
    breakpoints: {
      sm: "576px",
      md: "768px",
      lg: "1024px",
      xl: "1140px",
    },
    spacing: {
      base: "16px",
    },
    borderRadius: {
      global: "3px",
    },
    transitionProperty: {
      global: "all",
    },
    transitionDuration: {
      global: "350ms",
    },
  },
});
