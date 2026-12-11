/**
 * GitHub Pages 静态 API 预生成（捐赠渠道开关）。
 *
 * CI 在 `next build` 之后运行（bun tooling/pages-export/generate-static-api.ts），
 * 把捐赠渠道开关写入 out/api/donate/config.json，Pages 版前端同源 fetch。
 * 渠道开关取项目服务端模块对环境变量的「已配置」判断——在 GitHub Actions 里
 * 把真实密钥配置为同名仓库 Secrets 并透传给构建进程即可，**密钥值本身
 * 不会写入任何产物**（只输出布尔开关，静态托管产物公开可下载，写入密钥等同泄露）。
 *
 * 注意：GitHub Secrets 仅在 Actions 构建期可用，Pages 运行时没有 GitHub
 * 提供的 secret 机制；且渠道开关为 true 时前端会展示支付入口，实际支付
 * 需要服务端（自建后端并以 NEXT_PUBLIC_API_BASE_URL 指向，见
 * docs/github-pages-deploy.md），否则 Pages 上支付请求 404。
 *
 * 音乐歌单/歌词不再预生成：前端改为 JSONP 直连 QQ 在线获取
 * （src/features/music/client-qq-music.ts，游客态即可）。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = path.resolve(import.meta.dirname, '../../out/api');

async function writeJson(relativePath: string, data: unknown): Promise<void> {
  const file = path.join(OUT_DIR, relativePath);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data), 'utf8');
  console.log(`[static-api] 写入 ${relativePath}`);
}

async function main(): Promise<void> {
  // 捐赠渠道开关：渠道判断读仓库 Secrets 透传的同名 env；server 模块
  // import 链较深，用动态 import 隔离顶层加载问题。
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
