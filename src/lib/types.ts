/**
 * 跨端数据结构。
 *
 * 关键约定：所有进入浏览器包的数据都是 **可 JSON 序列化** 的纯值。
 * 日期统一存 ISO 字符串，显示用的日期在构建期就格式化成字符串
 * （避免服务端 Node 的 ICU 与浏览器 ICU 输出不一致，导致 hydration 报错）。
 */

/**
 * 文章内部结构（构建期使用，保留 Date 对象）。
 * 浏览器端只消费序列化后的 PostSummary / PostDetail。
 */
export interface Post {
  slug: string;
  title: string;
  date: Date;
  description?: string;
  image?: string;
  tags: string[];
  category?: string;
  videoEmbed?: string;
  content: string;
}

/** 文章摘要（列表 / 卡片 / 搜索结果用） */
export interface PostSummary {
  slug: string;
  title: string;
  /** 发布日期（ISO 8601，UTC） */
  date: string;
  /** 预格式化的显示日期，如 "2025年11月15日" */
  dateLabel: string;
  /** 摘要（构建期从正文或 front matter 生成） */
  excerpt: string;
  description?: string;
  image?: string;
  tags: string[];
  category?: string;
  /** 视频源地址（B 站等），有值时文章页展示播放器 */
  videoEmbed?: string;
}

/** 文章详情（文章页用） */
export interface PostDetail extends PostSummary {
  /** Markdown 原文 */
  content: string;
  /** 估算阅读时长（分钟） */
  readingMinutes: number;
}

export interface TagInfo {
  tag: string;
  count: number;
}

/** 客户端搜索索引条目（public/search.json） */
export interface SearchHit {
  title: string;
  url: string;
  /** ISO 8601（UTC） */
  date: string;
  /** 预格式化的显示日期 */
  dateLabel: string;
  description?: string;
  image?: string;
  tags?: string[];
  category?: string;
  /** 正文纯文本，用于关键词匹配 */
  content?: string;
}

export type PageKind = "home" | "tags" | "post" | "not-found";

/**
 * 路由载荷：构建期写入 HTML（`#__ROUTE_PAYLOAD__`），浏览器端据此渲染，
 * 开发模式下退化为读取 `/__route-data.json`。
 */
export interface RoutePayload {
  kind: PageKind;
  /** 当前路由路径 */
  pathname: string;
  /** 版权年份（构建期确定，避免跨年时 SSR / CSR 不一致） */
  year: number;
  /** 全站文章总数（页脚展示，构建期确定） */
  postCount: number;
  /** 首页 / 404 页的文章摘要列表 */
  posts?: PostSummary[];
  /** 标签页：标签清单 */
  tags?: TagInfo[];
  /** 标签页：标签 → 文章摘要 */
  postsByTag?: Record<string, PostSummary[]>;
  /** 文章页：文章详情 */
  post?: PostDetail;
}
