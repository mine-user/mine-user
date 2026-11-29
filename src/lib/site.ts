/**
 * 全站静态配置（唯一入口）。
 *
 * 这里只放「编译期就能确定」的值 —— 客户端组件与构建期脚本共用同一份。
 * 依赖部署环境的值（站点域名等）一律放在 src/lib/site-url.ts，
 * 该文件只允许在构建期 / 服务端引入，避免把 process.env 打进浏览器包。
 *
 * colors 与 src/styles/uno.css 的 :root 设计令牌保持一致
 * （CSS 读不到 TS，改动后执行 `bun run check:tokens` 校验）。
 */

export interface SiteColors {
  brand: string;
  heading: string;
  muted: string;
  background: string;
  backgroundDark: string;
}

export interface SiteConfig {
  /** 站名 */
  title: string;
  /** 拉丁署名（刊头小字 / 分享卡 / JSON-LD alternateName） */
  alternateName: string;
  /** 站点描述（SEO / 分享卡默认文案） */
  description: string;
  /** 标语（分享卡页脚等场景） */
  tagline: string;
  /** 导航 */
  nav: readonly { label: string; href: string }[];
  /** 印章名标（刊头方章内取的名字核心字） */
  sealChar: string;
  /** 品牌色板，与 uno.css 令牌同步 */
  colors: SiteColors;
  /** 首页信息流每批渲染的文章数（滚动到底部自动加载下一批） */
  feedBatchSize: number;
  /** 阅读时长估算：每分钟字数 */
  readingCharsPerMinute: number;
  /** 摘要截断长度（字符） */
  excerptChars: number;
  /** Open Graph 分享卡尺寸 */
  og: { width: number; height: number };
}

export const site = {
  title: "张文涛",
  alternateName: "Zhang Wentao",
  description: "个人网站与博客，记录与写作。",
  tagline: "随笔 · 生活 · 影像",
  nav: [
    { label: "首页", href: "/" },
    { label: "标签", href: "/tags" },
  ],
  sealChar: "文",
  colors: {
    brand: "#0073ec",
    heading: "#1e2740",
    muted: "#716f8a",
    background: "#ffffff",
    backgroundDark: "#111016",
  },
  feedBatchSize: 9,
  readingCharsPerMinute: 400,
  excerptChars: 80,
  og: { width: 1200, height: 630 },
} as const satisfies SiteConfig;
