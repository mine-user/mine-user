/**
 * iOS 主屏启动图索引。
 *
 * 图片随源码放在 src/assets/launch，静态 import 后由构建器输出到
 * /_next/static/media/<name>.<hash>.png，天然带 immutable 缓存。
 * 这里按「像素尺寸」建映射：metadata.ts 用 device-width × 像素比 拼出的
 * 宽高作 key 取对应 URL（见 SITE_APPLE_SPLASH_SCREENS）。
 *
 * 新增设备：补图 splash-<宽>x<高>.png、在本文件加 import 与映射，
 * 并在 src/config/site/seo.ts 的设备表加一行，三者缺一会在构建期报错。
 */
import splash640x1136 from './splash-640x1136.png';
import splash750x1334 from './splash-750x1334.png';
import splash768x1024 from './splash-768x1024.png';
import splash828x1792 from './splash-828x1792.png';
import splash1080x2340 from './splash-1080x2340.png';
import splash1125x2436 from './splash-1125x2436.png';
import splash1170x2532 from './splash-1170x2532.png';
import splash1179x2556 from './splash-1179x2556.png';
import splash1206x2622 from './splash-1206x2622.png';
import splash1242x2688 from './splash-1242x2688.png';
import splash1260x2736 from './splash-1260x2736.png';
import splash1284x2778 from './splash-1284x2778.png';
import splash1290x2796 from './splash-1290x2796.png';
import splash1320x2868 from './splash-1320x2868.png';
import splash1398x2034 from './splash-1398x2034.png';
import splash1488x2266 from './splash-1488x2266.png';
import splash1536x2048 from './splash-1536x2048.png';
import splash1620x2160 from './splash-1620x2160.png';
import splash1640x2360 from './splash-1640x2360.png';
import splash1668x2388 from './splash-1668x2388.png';
import splash1668x2420 from './splash-1668x2420.png';
import splash1878x2670 from './splash-1878x2670.png';
import splash2034x1398 from './splash-2034x1398.png';
import splash2048x1536 from './splash-2048x1536.png';
import splash2048x2732 from './splash-2048x2732.png';
import splash2064x2752 from './splash-2064x2752.png';
import splash2160x1620 from './splash-2160x1620.png';
import splash2224x1668 from './splash-2224x1668.png';
import splash2266x1488 from './splash-2266x1488.png';
import splash2360x1640 from './splash-2360x1640.png';
import splash2388x1668 from './splash-2388x1668.png';
import splash2420x1668 from './splash-2420x1668.png';
import splash2670x1878 from './splash-2670x1878.png';
import splash2732x2048 from './splash-2732x2048.png';
import splash2752x2064 from './splash-2752x2064.png';

/** key 为像素尺寸 `${宽}x${高}`，与设备表按像素比换算后一致 */
export const SPLASH_IMAGES: Record<string, { src: string }> = {
  '640x1136': splash640x1136,
  '750x1334': splash750x1334,
  '768x1024': splash768x1024,
  '828x1792': splash828x1792,
  '1080x2340': splash1080x2340,
  '1125x2436': splash1125x2436,
  '1170x2532': splash1170x2532,
  '1179x2556': splash1179x2556,
  '1206x2622': splash1206x2622,
  '1242x2688': splash1242x2688,
  '1260x2736': splash1260x2736,
  '1284x2778': splash1284x2778,
  '1290x2796': splash1290x2796,
  '1320x2868': splash1320x2868,
  '1398x2034': splash1398x2034,
  '1488x2266': splash1488x2266,
  '1536x2048': splash1536x2048,
  '1620x2160': splash1620x2160,
  '1640x2360': splash1640x2360,
  '1668x2388': splash1668x2388,
  '1668x2420': splash1668x2420,
  '1878x2670': splash1878x2670,
  '2034x1398': splash2034x1398,
  '2048x1536': splash2048x1536,
  '2048x2732': splash2048x2732,
  '2064x2752': splash2064x2752,
  '2160x1620': splash2160x1620,
  '2224x1668': splash2224x1668,
  '2266x1488': splash2266x1488,
  '2360x1640': splash2360x1640,
  '2388x1668': splash2388x1668,
  '2420x1668': splash2420x1668,
  '2670x1878': splash2670x1878,
  '2732x2048': splash2732x2048,
  '2752x2064': splash2752x2064,
};