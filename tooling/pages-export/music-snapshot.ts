/**
 * GitHub Actions 定时快照：VIP 曲目播放直链（vkey）。
 *
 * 运行方式：bun tooling/pages-export/music-snapshot.ts（见 music-snapshot.yml，
 * cron 每 6 小时），QQ_MUSIC_COOKIE 由仓库 Secrets 经 workflow env 注入。
 *
 * 为什么只快照 VIP：QQ 播放直链带 vkey 签名、有时效（实测约数小时），快照
 * 能覆盖「快照 → 下次刷新」窗口；免费曲目则由前端 JSONP 直连 QQ 实时解析
 * （访客出口 IP，永远新鲜），无需快照、也不给 QQ 上游增加多余调用量。
 * VIP 音源游客态 100% 无音源，必须带 VIP 账号 Cookie 的服务端调用 ——
 * 在「只用 GitHub、不自建后端」的约束下，Actions 构建期是唯一合规位置。
 *
 * Cookie 安全：QQ_MUSIC_COOKIE 只存 GitHub Secrets，本脚本把解析出的
 * 直链写进 public/music-data/play-urls.json（vkey 短时效签名链接，
 * 与账号凭据不同，泄露影响有限），Cookie 本体绝不写入任何产物。
 *
 * 风险控制：逐首间隔 300ms、只解析 VIP 曲目，降低 QQ 风控概率。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { SITE_MUSIC } from '../../src/config/site/music';
import { getPlayUrl, getPlaylistTracks } from '../../src/features/music/server/qq-music-api';

const OUT_FILE = path.resolve(import.meta.dirname, '../../public/music-data/play-urls.json');
const REQUEST_DELAY_MS = 300;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<void> {
  const cookie = process.env.QQ_MUSIC_COOKIE?.trim() ?? '';
  if (!cookie) {
    console.log('[music-snapshot] 未配置 QQ_MUSIC_COOKIE，跳过快照（Pages 播放走 JSONP 游客态）');
    return;
  }
  if (!SITE_MUSIC.enabled || !SITE_MUSIC.playlistId) {
    console.log('[music-snapshot] 音乐功能未启用，跳过');
    return;
  }

  const tracks = await getPlaylistTracks(SITE_MUSIC.playlistId);
  const vipTracks = tracks.filter((track) => track.fee === 'vip');
  console.log(
    `[music-snapshot] 歌单 ${tracks.length} 首，VIP ${vipTracks.length} 首（免费曲由前端 JSONP 实时解析）`,
  );

  const urls: Record<string, string> = {};
  let failed = 0;
  for (const [index, track] of vipTracks.entries()) {
    try {
      const url = await getPlayUrl(track.songmid, SITE_MUSIC.quality);
      if (url) urls[track.songmid] = url;
    } catch (error) {
      failed += 1;
      console.warn(`[music-snapshot] ${track.songmid} 解析失败`, error);
    }
    if ((index + 1) % 20 === 0) {
      console.log(`[music-snapshot] 进度 ${index + 1}/${vipTracks.length}`);
    }
    await sleep(REQUEST_DELAY_MS);
  }

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(urls), 'utf8');
  console.log(
    `[music-snapshot] 完成：成功 ${Object.keys(urls).length} 首 / 失败 ${failed} 首 → ${path.relative(process.cwd(), OUT_FILE)}`,
  );
}

main().catch((error) => {
  console.error('[music-snapshot] 快照失败', error);
  process.exit(1);
});
