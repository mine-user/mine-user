import { SITE_ANALYTICS_URL } from './analytics';

/**
 * PWA / Service Worker 配置：路径、主题色、注册行为、生命周期与 SW CSP 白名单。
 * SW 源码由 esbuild 单独编译，只能通过相对路径引用本文件——这里必须保持
 * 零静态资源 import；manifest 的图标与截图见 ./assets.ts。
 */
export const SITE_PWA = {
  /** manifest 的 theme_color / background_color */
  themeColor: '#15161a',
  /** Safari 顶部工具栏着色 */
  browserThemeColor: '#1d1e20',

  /** SW 源码路径（相对仓库根目录）与对外脚本地址 */
  swSrc: 'src/app/sw.ts',
  swUrl: '/service-worker/sw.js',
  scope: '/',
  /** 文档请求离线且无缓存时的兜底页 */
  offlineUrl: '/offline-fallback',
  /**
   * 迁移期要注销的旧 SW 路径（按时间顺序：手写 sw.js、上一版 Serwist 目录）
   * 与旧手写缓存前缀。改名后旧地址不再提供脚本，残留 registration 必须清掉。
   */
  legacySwPaths: ['/sw.js', '/serwist/sw.js'],
  legacyCachePrefix: 'site-',

  /** 注册行为：关闭自动 reload/history 改写，避免后台恢复时白屏 */
  updateViaCache: 'none' as const,
  cacheOnNavigation: false,
  reloadOnOnline: false,

  /** SW 生命周期与缓存边界 */
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  apiPrefix: '/api/',

  /**
   * CSP 跨域白名单的单一数据源：next.config.ts 据此分别生成页面 CSP 与 SW CSP，
   * 避免两处手写重复导致漂移。按用途分档，页面与 SW 各取所需：
   *  - script / frame：页面加载 <script> 与 iframe 需要的来源；
   *  - connectShared：页面与 SW 都要 fetch 的来源；
   *  - connectSwOnly：仅 SW 直连的来源（音乐 CDN 由 worker 跨域取，页面只请求同源 /api，故不放进页面 CSP）。
   */
  csp: {
    script: [
      SITE_ANALYTICS_URL,
      'https://va.vercel-scripts.com',
      // 音乐组件的浏览器端 JSONP（Pages 版歌词在线获取 client-qq-music.ts、
      // 播放兜底 client-qq-vkey.ts）。c.y.qq.com 的歌单/歌词接口对非 y.qq.com
      // Referer 返回 invalid referer，已弃用不再放行。
      'https://u.y.qq.com',
    ],
    frame: [],
    connectShared: [
      SITE_ANALYTICS_URL,
      'wss://cloud.umami.is',
      'https://va.vercel-scripts.com',
    ],
    connectSwOnly: [
      'https://*.stream.qqmusic.qq.com',
      'https://*.music.tc.qq.com',
      'https://*.tc.qq.com',  
      'https://y.gtimg.cn',
      'https://*.gtimg.cn',
    ],
  },
} as const;
