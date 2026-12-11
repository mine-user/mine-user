/**
 * GitHub Pages 静态 API 预生成（项目自建）。
 *
 * CI 在 `next build` 之后运行（bun tooling/pages-export/generate-static-api.ts），
 * 复用项目服务端模块把可静态化的接口数据写入 out/api/ 下的各 JSON 文件，
 * Pages 版前端同源 fetch，不依赖主站：
 *  - out/api/music/playlist.json      歌单曲目列表（QQ 上游，构建期拉取）
 *  - out/api/music/lyric/<mid>.json   LRC 歌词（固定内容，随歌单逐首生成）
 *  - out/api/donate/config.json       捐赠渠道开关（纯配置；CI 无密钥时为全关）
 *
 * 不做静态化的端点（play 播放地址 vkey 有时效；支付下单/订单状态/留言需要
 * 密钥与服务端状态）：Pages 版 play 由前端 JSONP 直连 QQ 兜底
 * （src/features/music/client-qq-vkey.ts），其余在 Pages 上不可用。
 *
 * 歌单拉取失败会令脚本退出非零（音乐是核心数据，构建失败比静默空歌单好）；
 * 单首歌词与捐赠配置失败只降级，不阻塞部署。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { SITE_MUSIC } from '../../src/config/site/music';
import { getLyric, getPlaylistTracks } from '../../src/features/music/server/qq-music-api';

const OUT_DIR = path.resolve(import.meta.dirname, '../../out/api');

async function writeJson(relativePath: string, data: unknown): Promise<void> {
  const file = path.join(OUT_DIR, relativePath);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data), 'utf8');
  console.log(`[static-api] 写入 ${relativePath}`);
}

async function main(): Promise<void> {
  if (SITE_MUSIC.enabled && SITE_MUSIC.playlistId) {
    // 歌单：核心数据，失败直接抛出（CI 重跑即可）
    const tracks = await getPlaylistTracks(SITE_MUSIC.playlistId);
    await writeJson('music/playlist.json', tracks);

    // 歌词：固定内容，随歌单逐首生成；单首失败降级为空歌词
    for (const track of tracks) {
      let lyric = '';
      try {
        lyric = await getLyric(track.songmid);
      } catch {
        console.warn(`[static-api] 歌词拉取失败，降级为空歌词：${track.songmid}`);
      }
      await writeJson(`music/lyric/${track.songmid}.json`, { lyric });
    }
  } else {
    console.log('[static-api] 音乐功能未启用或歌单 ID 缺失，跳过音乐数据');
  }

  // 捐赠渠道开关：CI 环境没有商户密钥，渠道开关为全关（与静态托管现实一致）；
  // server 模块 import 链较深，用动态 import 隔离顶层加载问题。
  let donateConfig = {
    channels: { alipay: false, wechat: false },
    wechatJsapi: false,
  };
  try {
    const donateServer = await import('../../src/features/donate/server/index');
    donateConfig = {
      channels: donateServer.getDonateChannelConfig(),
      wechatJsapi: donateServer.isWechatJsapiConfigured(),
    };
  } catch (error) {
    console.warn('[static-api] 捐赠配置读取失败，写入全关配置', error);
  }
  await writeJson('donate/config.json', donateConfig);
}

main().catch((error) => {
  console.error('[static-api] 生成失败', error);
  process.exit(1);
});
