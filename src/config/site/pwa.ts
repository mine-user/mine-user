
import { SITE_ANALYTICS_URL } from './analytics';

/**
 * 统计服务主机名（从 SITE_ANALYTICS_URL 解析）。SW 由 esbuild 单独编译、
 * 不能用路径别名，src/app/sw.ts 通过相对路径引用本文件消费此清单。
 */
const ANALYTICS_HOSTNAME = new URL(SITE_ANALYTICS_URL).hostname;

/**
 * PWA / Service Worker 配置：路径、主题色、注册行为、生命周期与 SW CSP 白名单。
 * SW 源码由 esbuild 单独编译，只能通过相对路径引用本文件——这里必须保持
 * 零静态资源 import、零 process.env 读取；manifest 的图标与截图见 ./assets.ts。
 * 部署形态判断（是否静态导出）由消费方自行完成，见 pwa-registration.tsx。
 */
export const SITE_PWA = {
  /** manifest 的 theme_color / background_color */
  themeColor: '#15161a',
  /** Safari 顶部工具栏着色 */
  browserThemeColor: '#1d1e20',

  /** SW 源码路径（相对仓库根目录）与对外脚本地址 */
  swSrc: 'src/app/sw.ts',
  swUrl: '/service-worker/sw.js',
  /**
   * 静态导出（GitHub Pages）版的注册脚本地址：站点根副本（CI 把
   * out/service-worker/sw.js 复制到 out/sw.js）。Serwist route 产物位于
   * /service-worker/ 子目录，静态托管会剥离其 Service-Worker-Allowed: /
   * 响应头，浏览器据此把脚本最大作用域限制为 /service-worker/，注册
   * scope '/' 必然被拒（SecurityError）；副本位于站点根，作用域不受限。
   * 主站（Vercel，可自定义响应头）不启用此地址，保持 swUrl 原值。
   * 注意：本文件被 sw.ts（esbuild 单独编译，读不到 process.env）引用，
   * 必须保持零环境变量读取；部署形态的实际判定在 pwa-registration.tsx。
   */
  staticExportSwUrl: '/sw.js',
  scope: '/',
  /** 文档请求离线且无缓存时的兜底页 */
  offlineUrl: '/offline-fallback',
  /**
   * 迁移期要注销的旧 SW 路径（按时间顺序：手写 sw.js、上一版 Serwist 目录、
   * 静态导出误注册的 route 地址）与旧手写缓存前缀。改名后旧地址不再提供
   * 脚本（或已被新地址取代），残留 registration 必须清掉，否则浏览器仍会
   * 尝试更新它并报 404 / scope 错误。注意：/sw.js 是静态导出版的正式注册
   * 地址（staticExportSwUrl），不能出现在清理清单里，否则每次页面加载都会
   * 把刚注册的 SW 注销掉；只清理历史遗留路径。
   */
  legacySwPaths: ['/serwist/sw.js', '/service-worker/sw.js'],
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
   * 统计服务主机名清单：src/app/sw.ts 据此把这些域名的跨域请求设为
   * NetworkOnly。defaultCache 末尾的「所有跨域请求」规则用 NetworkFirst，
   * 统计脚本（script.js / recorder.js / /api/event 上报）网络抖动时 SW 会
   * 抛 no-response 未捕获错误且缓存第三方脚本无离线价值；直连网络后失败
   * 由浏览器自行处理，控制台不再有 SW 报错。
   */
  analyticsHostnames: [ANALYTICS_HOSTNAME],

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
