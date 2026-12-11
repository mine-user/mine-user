import type { MetadataRoute } from 'next';

import {
  SITE_AUTHOR_NAME,
  SITE_BASE_PATH,
  SITE_DESCRIPTION,
  SITE_LANG,
  SITE_PWA,
} from '@/config/site';
import { SITE_PWA_ICONS, SITE_PWA_SCREENSHOTS } from '@/config/site/assets';

// output: 'export'（GitHub Pages，见 next.config.ts 的静态导出开关）要求显式声明静态化
export const dynamic = 'force-static';

/**
 * manifest 的路径字段统一加部署前缀：
 * GitHub Pages 项目站点托管在 /<repo>/ 子路径下，PWA 的 scope / start_url
 * 若仍为根路径 /，安装校验会因 SW scope 不匹配而失败。
 * SITE_BASE_PATH 在主站 / 本地构建为空串（保持 '/' 原值）。
 */
const withBase = (path: string) =>
  SITE_BASE_PATH && path.startsWith('/') && !path.startsWith(`${SITE_BASE_PATH}/`)
    ? `${SITE_BASE_PATH}${path}`
    : path;

export default function manifest(): MetadataRoute.Manifest {
  const base = SITE_BASE_PATH || '/';

  return {
    name: SITE_AUTHOR_NAME,
    short_name: SITE_AUTHOR_NAME,
    id: base,
    lang: SITE_LANG,
    description: SITE_DESCRIPTION,
    // 桌面安装默认启用 WCO：display_override 优先于 display；
    // Next 的 Manifest 类型里 display 不接受 window-controls-overlay，故保留 standalone 作回退值。
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone'],
    scope: base,
    start_url: base,
    // 个人主页同时适配竖屏与横屏（见样式里的 landscape 分支），显式声明 any
    // 避免部分终端按默认 portrait 锁方向。
    orientation: 'any',
    // 便于应用商店/浏览器归类，提升安装面板的展示质量。
    categories: ['personalization', 'portfolio'],
    theme_color: SITE_PWA.themeColor,
    background_color: SITE_PWA.themeColor,
    icons: SITE_PWA_ICONS.map((icon) => ({ ...icon, src: withBase(icon.src) })),
    screenshots: SITE_PWA_SCREENSHOTS.map((screenshot) => ({
      src: withBase(screenshot.src),
      sizes: screenshot.sizes,
      type: screenshot.type,
      form_factor: screenshot.formFactor,
      label: `${SITE_AUTHOR_NAME}个人主页${screenshot.formFactor === 'wide' ? '桌面端' : '移动端'}`,
    })),
  };
}
