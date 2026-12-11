/**
 * GitHub Actions 定时快照：歌单 + 播放直链（vkey）。
 *
 * 运行方式：bun tooling/pages-export/music-snapshot.ts（见 music-snapshot.yml，
 * cron 每 6 小时），QQ_MUSIC_COOKIE 由仓库 Secrets 经 workflow env 注入。
 *
 * 快照范围（Pages 前端 music-data/ 同源读取）：
 *  - playlist.json  歌单曲目列表（游客 JSONP 已被 QQ 的 Referer/模块校验
 *                   阻断 —— c.y.qq.com 返回 invalid referer、musicu.fcg 的
 *                   GetDissInfo 返回 500003，实测见 docs，必须服务端拉取）；
 *  - play-urls.json 全量播放直链（vkey 有时效约数小时；免费曲的浏览器端
 *                   游客解析也已失效 —— musicu.fcg 对无签名/非授信环境返回
 *                   104009/1000，实测见 docs —— 因此免费+VIP 一并快照）。
 *  歌词不在快照内：musicu.fcg 的 PlayLyricInfo 实测对 github.io Referer
 *  宽松，前端 JSONP 实时获取（src/features/music/client-qq-music.ts）。
 *
 * Cookie 安全：QQ_MUSIC_COOKIE 只存 GitHub Secrets，解析出的直链是短时效
 * 签名链接，Cookie 本体绝不写入任何产物。
 *
 * 风险控制：逐首间隔 300ms，全量 592 首 ≈ 5 分钟。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { SITE_MUSIC } from '../../src/config/site/music';
import { getPlayUrl, getPlaylistTracks } from '../../src/features/music/server/qq-music-api';

const OUT_DIR = path.resolve(import.meta.dirname, '../../public/music-data');
const REQUEST_DELAY_MS = 300;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function writeJson(fileName: string, data: unknown): Promise<void> {
  const file = path.join(OUT_DIR, fileName);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data), 'utf8');
  console.log(`[music-snapshot] 写入 ${fileName}`);
}

async function main(): Promise<void> {
  const cookie = process.env.QQ_MUSIC_COOKIE?.trim() ?? '';
  if (!cookie) {
    console.log('[music-snapshot] 未配置 QQ_MUSIC_COOKIE，跳过快照（Pages 音乐将不可用：歌单/播放均无游客态获取路径，见文件头说明）');
    return;
  }
  if (!SITE_MUSIC.enabled || !SITE_MUSIC.playlistId) {
    console.log('[music-snapshot] 音乐功能未启用，跳过');
    return;
  }

  // 歌单：核心数据，失败直接抛出（CI 重跑即可）
  const tracks = await getPlaylistTracks(SITE_MUSIC.playlistId);
  await writeJson('playlist.json', tracks);
  console.log(`[music-snapshot] 歌单 ${tracks.length} 首（免费 ${
    tracks.filter((track) => track.fee !== 'vip').length
  } / VIP ${tracks.filter((track) => track.fee === 'vip').length}）`);

  // 播放直链：全量快照（免费曲的游客 JSONP 解析也已失效，见文件头说明）
  const urls: Record<string, string> = {};
  let failed = 0;
  for (const [index, track] of tracks.entries()) {
    try {
      const url = await getPlayUrl(track.songmid, SITE_MUSIC.quality);
      if (url) urls[track.songmid] = url;
    } catch (error) {
      failed += 1;
      console.warn(`[music-snapshot] ${track.songmid} 解析失败`, error);
    }
    if ((index + 1) % 50 === 0) {
      console.log(`[music-snapshot] 进度 ${index + 1}/${tracks.length}`);
    }
    await sleep(REQUEST_DELAY_MS);
  }
  await writeJson('play-urls.json', urls);
  console.log(`[music-snapshot] 直链：成功 ${Object.keys(urls).length} / 失败 ${failed}`);
}

main().catch((error) => {
  console.error('[music-snapshot] 快照失败', error);
  process.exit(1);
});
