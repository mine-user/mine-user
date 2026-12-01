# 张文涛 · 个人博客

基于 **Rspack（Rsbuild）** + React 19 的个人博客，内容为随笔、生活与影像。文章列表、正文与配图在 **构建期从飞书知识库同步**，项目内不再维护文章文件。全站统一使用抖音美好体（单文件预加载），支持深浅色主题、站内搜索、RSS 与构建期生成的 Open Graph 分享卡。

> 2026 年从 Next.js 16（App Router / RSC）迁移到 Rspack 静态站点方案，详见文末「迁移说明」。

## 技术栈

- **构建**：Rsbuild 2.3.5（Rspack 内核）+ @rsbuild/plugin-react
- **框架**：React 19 + TypeScript 7（无 RSC，纯客户端 hydration）
- **样式**：UnoCSS 66（PostCSS 插件）+ 手写设计令牌
- **渲染**：构建期 SSG —— 每个 URL 预渲染一份静态 HTML
- **分享卡**：satori + @resvg/resvg-js 构建期生成 PNG
- **运行环境**：bun（脚本）/ node ≥ 18（预览服务器），产出物是纯静态文件

## 目录结构

```
├── src/
│   ├── index.html            # 开发期 HTML 模板
│   ├── app.tsx               # 应用根组件（页面装配 + 全局交互组件）
│   ├── entry-client.tsx      # 浏览器入口：读载荷 → hydrate
│   ├── entry-server.tsx      # 构建期入口：renderToString
│   ├── pages/                # HomePage / TagsPage / PostPage / NotFoundPage
│   ├── components/
│   │   ├── layout/           # 页头页脚、主题初始化、锚点、滚动
│   │   ├── post/             # 文章卡片、列表
│   │   └── ui/               # 搜索、Markdown、灯箱、主题切换等通用组件
│   ├── lib/                  # 内容读取（飞书快照）、SEO、HTML 模板、路由载荷、主题、工具
│   ├── styles/               # uno.css（令牌 + 全局样式）、fonts.css（字体表）
│   └── types/                # 环境声明（CSS 模块、第三方库）
├── server/
│   ├── index.ts              # 本地预览服务器（node:http，bun/node 均可运行）
│   └── integrations/feishu/  # 飞书客户端、Wiki 节点、Docx 块 → Markdown、素材下载
├── scripts/
│   ├── sync-feishu.ts        # 构建期同步飞书知识库 → 快照 + 本地图片
│   ├── dev.ts                # 开发服务器：生成路由数据 + 启动 Rsbuild
│   ├── routes.ts             # 路由表与输出路径映射（构建期/开发期共用）
│   ├── build-ssg.ts          # 按路由预渲染 HTML
│   ├── gen-static.ts         # 生成 search.json / feed.xml / robots / sitemap / manifest
│   ├── gen-og.tsx            # 生成 OG 分享卡 PNG
│   ├── test-feishu.ts        # 飞书集成自测（假 fetch，无需真实凭据）
│   └── check-tokens.ts       # 校验 UnoCSS 令牌与 site 配置一致
├── public/                   # 静态资源：字体（单个 DouyinSansBold.otf）、favicon、icon
│   └── media/feishu/         # 构建期从飞书下载的正文图片（生成物）
├── .feishu-cache/posts.json  # 构建期生成的文章快照（生成物）
├── uno.config.ts             # UnoCSS 主题与预设
├── rsbuild.config.ts         # Rsbuild 构建配置
└── vercel.json               # Vercel 部署配置（outputDirectory: dist/client）
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `bun run dev` | 同步飞书内容 → 开发服务器（Rsbuild dev + 路由数据） |
| `bun run build` | 完整构建：同步飞书 → 类型检查 → 客户端 → 静态数据 → 分享卡 → 预渲染 |
| `bun run sync:feishu` | 只同步飞书知识库（生成快照与本地图片） |
| `bun run test:feishu` | 飞书集成自测（假 fetch，无需真实凭据） |
| `bun run build:client` | 仅打客户端包（`dist/client/`） |
| `bun run build:ssg` | 仅做预渲染（需先完成 build:client） |
| `bun run start` / `preview` | 启动预览服务器（默认 3000 端口） |
| `bun run typecheck` | TypeScript 全量类型检查 |
| `bun run check:tokens` | 校验设计令牌与配置一致性 |

构建产物全部落在 `dist/client/`，是纯静态文件，可直接部署到任意静态托管。

## 构建流程

```
bun run build
  ├─ sync:feishu → sync-feishu   拉取知识库 → .feishu-cache/posts.json + public/media/feishu/
  ├─ typecheck                  TypeScript 全量检查
  ├─ build:client → rsbuild     打包 JS/CSS + 复制 public/
  ├─ build:static → gen-static  search.json / feed.xml / robots / sitemap / manifest
  ├─ build:og → gen-og          /og/default.png + 每篇文章一张 PNG
  └─ build:ssg → build-ssg      按路由预渲染 index.html
```

输出采用**目录式路径**（`/tags` → `dist/client/tags/index.html`），任何静态托管无需 rewrite 规则即可解析无扩展名 URL。

### 路由数据如何到达客户端

构建期把当前页面的数据序列化进 HTML：

```html
<script id="__ROUTE_PAYLOAD__" type="application/json">{ ... }</script>
```

客户端启动时优先读取内联载荷完成 hydration（**零额外请求**）；开发环境没有预渲染步骤，退化为读取 `/__route-data.json`。

## 字体

全站（正文、标题、导航、代码块以外的所有文本、OG 分享卡）统一使用 **抖音美好体 Bold（Douyin Sans Bold）**，
字体文件随仓库入库，**零外部字体请求**。

全站只有一个字体文件：`public/fonts/DouyinSansBold.otf`（CFF 轮廓，单字重 700）。
网页 `@font-face` 与构建期 OG 分享卡都直接读这一份，不再维护 woff2 子集、哈希副本或 `assets/fonts/` 复制步骤。

```
public/fonts/DouyinSansBold.otf    全站唯一字体文件（随 public/ 原样复制到 dist/client）
   ├─▶ src/styles/fonts.css         @font-face（format('opentype')）
   ├─▶ src/lib/font-assets.ts       preload 用的站点路径
   └─▶ scripts/gen-og.tsx           satori 直接读入渲染分享卡
```

要点：

- **单文件 · 一次请求**：`<head>` 里用 `<link rel="preload" as="font" type="font/otf" crossorigin>` 提前发起，
  配合 `font-display: swap`，文字先可见、字体到位后整体替换。
- **缓存策略**：文件名不带内容哈希，`vercel.json` 对 `/fonts/(.*)` 使用 7 天缓存；替换字体后访客最迟一周内更新。
- **体积取舍**：OTF 约 2 MB，比此前 249 KB 的 woff2 子集大 —— 这是「全站只保留一个字体文件」的代价，首屏字体到位会更慢。
- **单字重映射到全区间**：`@font-face` 声明 `font-weight: 100 900`，让 400/700/900 的请求全部命中同一份字形，
  避免浏览器伪加粗，保证全站字形一致。
- **代码块保留等宽字体**：`pre/code/kbd/samp` 仍用 `monospace`，这是可读性刚需，不在「全站换字体」范围内。
- **更换字体**：直接替换 `public/fonts/DouyinSansBold.otf` 即可；若文件名变化，同步修改
  `src/styles/fonts.css`、`src/lib/font-assets.ts`、`scripts/gen-og.tsx`。

## 环境变量

见 `.env.example`：

- `PUBLIC_SITE_URL` —— 站点地址（可选）。**未配置时不再回退到 localhost**，此时不生成 `sitemap.xml`、canonical 留空。
- `FEISHU_APP_ID` / `FEISHU_APP_SECRET` —— 飞书自建应用凭证（**必填**）。
- `FEISHU_WIKI_SPACE_ID` / `FEISHU_WIKI_PARENT_NODE_TOKEN` —— 文章所在知识空间与父节点 Token（**必填**）。
- `FEISHU_API_BASE_URL` / `FEISHU_TOKEN_URL` —— 私有化部署或代理时可选覆盖。

## 内容来源（飞书知识库）

文章列表、正文与图片都在构建期从飞书知识库拉取；项目内的本地文章与配图已移除：

- **文章范围**：`FEISHU_WIKI_PARENT_NODE_TOKEN` 下的**直接 docx 子节点**；sheet 等其它类型忽略，同一文档去重。
- **元数据**：标题取节点标题；日期取文档创建时间；slug 取节点 Token；标签与分类留空。
- **摘要 / 封面**：摘要截断自正文，封面取正文第一张图片。
- **图片**：构建时下载到 `public/media/feishu/`（文件名取 token 的哈希），Markdown 图片链接改写为该静态路径，长期有效。
- **失败策略**：环境变量缺失或任意接口请求失败时，同步脚本以非 0 退出，构建直接失败，避免发布空白站点。

飞书应用需具备知识库节点读取、文档读取、素材下载权限，并被加入目标知识库。

## 部署

产物在 `dist/client/`，任意静态托管均可：

- **Vercel**：仓库已带 `vercel.json`（`outputDirectory: dist/client`，`cleanUrls: true`），直接部署即可。
- **Netlify / Cloudflare Pages / 对象存储**：上传 `dist/client/` 目录，索引文档设为 `index.html`。
- **Nginx**：把 `/` 指向 `dist/client`，对带内容哈希的 `/static/` 加 `immutable` 缓存头；`/fonts/` 因文件名不带哈希，建议只给较短缓存（如 7 天）。

构建环境需要 bun（或用 node 跑 `scripts/*.ts` 需配 tsx）；构建命令为 `bun run build`，发布目录 `dist/client`。部署平台必须配置 `.env.example` 中的 `FEISHU_*` 变量，否则同步步骤会失败并中断构建。

> ⚠️ **`bun.lock` 会写死每个包的 tarball 直链，有两个必须避开的坑：**
>
> 1. **不要在镜像源下重建锁文件。** 国内镜像（`registry.npmmirror.com` 等）会把直链指向镜像，海外 CI / 服务器连不上，表现为 `FailedToOpenSocket downloading tarball`。
> 2. **registry 配置必须带尾斜杠。** 写成 `registry=https://registry.npmjs.org`（无尾斜杠）时，bun 会把前缀与包路径直接拼接，写出 `registry.npmjs.orgargparse/-/argparse-2.0.1.tgz` 这种**少一个斜杠**的畸形地址，同样下载失败。
>
> 提交前请自检：
>
> ```bash
> grep -c 'npmmirror\|aliyun\|taobao' bun.lock            # 期望 0
> grep -o 'https://registry[^"]*' bun.lock | head -3        # 形如 .../<包名>/-/<文件>.tgz
> ```
>
> 推荐本地 `.npmrc` 写 `registry=https://registry.npmjs.org/`（带尾斜杠）。

## 迁移说明（Next.js → Rspack）

| 维度 | Next.js 16 | 现在 |
| --- | --- | --- |
| 路由 | `app/` 目录约定 + RSC | `scripts/routes.ts` 显式路由表 |
| 渲染 | 按需 SSR / RSC 流式 | 构建期 SSG，静态 HTML |
| 数据 | 服务端组件直取 | 构建期注入内联 JSON 载荷 |
| 分享卡 | `next/og` 运行时 `ImageResponse` | satori + resvg 构建期生成 PNG |
| 样式 | `app/uno.css` | `src/styles/uno.css` + `src/styles/fonts.css` |
| 预览服务 | `next start` | `server/index.ts`（node:http，纯静态文件服务） |

同时修掉的问题：站点地址回退到 localhost 污染 sitemap/RSS、日期解析失败静默取 0、滚动锁互相覆盖、灯箱重复初始化、列表每批重建 observer、`toLocaleDateString` 造成 SSR/CSR 水合不一致、Footer 使用运行时年份、Markdown 转纯文本逻辑重复三处、内容缓存签名过弱、RSS `enclosure length="0"` 非法、manifest 指向不存在的图标、OG 逻辑依赖 node_modules 内部目录结构、主题令牌两处定义不一致。
