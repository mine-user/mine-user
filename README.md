# 张文涛 · 个人博客

基于 **Rspack（Rsbuild）** + React 19 的个人博客，内容为随笔、生活与影像。全站统一使用抖音美好体（单文件预加载），支持深浅色主题、站内搜索、RSS 与构建期生成的 Open Graph 分享卡。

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
│   ├── lib/                  # 内容读取、SEO、HTML 模板、路由载荷、主题、工具
│   ├── styles/               # uno.css（令牌 + 全局样式）、fonts.css（字体表）
│   └── types/                # 环境声明（CSS 模块、第三方库）
├── content/                  # 文章（Markdown + front matter）
├── scripts/
│   ├── dev.ts                # 开发服务器：生成路由数据 + 监听内容变更
│   ├── routes.ts             # 路由表与输出路径映射（构建期/开发期共用）
│   ├── build-ssg.ts          # 按路由预渲染 HTML
│   ├── gen-static.ts         # 生成 search.json / feed.xml / robots / sitemap / manifest
│   ├── gen-og.tsx            # 生成 OG 分享卡 PNG
│   ├── sync-fonts.ts         # 同步 OG 所需字体（fonts/ → assets/fonts/）
│   ├── check-tokens.ts       # 校验 UnoCSS 令牌与 site 配置一致
│   ├── check-font-coverage.ts# 校验站点用字都在字体子集内（构建前必跑）
│   ├── build-fonts.py        # 【作者工具】把 OTF 裁成单文件 webfont 并生成 fonts.css
│   ├── font-sources.json     # 站点用字扫描范围（裁子集与校验共用）
│   └── font-charset.json     # 已发布字体子集的覆盖码位（由 build-fonts.py 生成）
├── fonts/                    # 字体源文件（DouyinSansBold.otf：裁子集与 OG 渲染的源头）
├── server/
│   ├── index.ts              # 本地预览服务器（node:http，bun/node 均可运行）
│ ├── public/                   # 静态资源：配图、字体（单文件 webfont）、favicon、icon
├── uno.config.ts             # UnoCSS 主题与预设
├── rsbuild.config.ts         # Rsbuild 构建配置
└── vercel.json               # Vercel 部署配置（outputDirectory: dist/client）
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `bun run dev` | 开发服务器（Rsbuild dev + 路由数据热更新） |
| `bun run build` | 完整构建：客户端 → 静态数据 → 分享卡 → 预渲染 |
| `bun run build:client` | 仅打客户端包（`dist/client/`） |
| `bun run build:ssg` | 仅做预渲染（需先完成 build:client） |
| `bun run start` / `preview` | 启动预览服务器（默认 3000 端口） |
| `bun run typecheck` | TypeScript 全量类型检查 |
| `bun run check:tokens` | 校验设计令牌与配置一致性 |
| `bun run check:font` | 校验站点用字都在字体子集内（`bun run build` 会自动先跑） |

构建产物全部落在 `dist/client/`，是纯静态文件，可直接部署到任意静态托管。

## 构建流程

```
bun run build
  ├─ prebuild → sync-fonts      同步 OG 字体到 assets/fonts/
  ├─ sync:feishu               同步飞书内容、文档与素材（未配置时保留 Markdown/快照）\n  ├─ check:font                校验站点用字都在字体子集内（不通过直接失败）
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

```
fonts/DouyinSansBold.otf                       源文件（CFF 轮廓，单字重 700）
   │  python3 scripts/build-fonts.py           （作者工具，构建机不需要 Python）
   ├─▶ public/fonts/douyin-sans/DouyinSansBold-<hash>.woff2   单文件 webfont，约 244 KB
   │      ├─▶ src/styles/fonts.css             自动生成的单条 @font-face
   │      ├─▶ src/lib/font-assets.ts           字体 URL / 哈希 / 字节数（preload 用）
   │      └─▶ scripts/font-charset.json        覆盖码位（供 check:font 校验）
   └─▶ assets/fonts/DouyinSansBold.otf         （sync-fonts 复制，供 satori 渲染 OG）
```

要点：

- **不分片 · 一次请求**：早先按 unicode-range 切成 98 片，一篇长文要发 21 个字体请求共 600 KB，
  还得等 CSS 解析完才知道该下哪几片 —— 「进页面后字体迟迟不出来」的根因是**发现延迟 + 多请求往返**。
  现在是**单个 woff2 文件**，`<head>` 里用 `<link rel="preload" as="font" crossorigin>` 提前发起，
  文字立刻可见（`font-display: swap`），字体到位后整体替换。
- **长期缓存**：文件名带内容哈希，`vercel.json` 给 `/fonts/(.*)` 加了 `immutable`，
  访客第二次进来直接命中本地缓存，零字体请求。
- **字符集**：站点实际用字（29 篇文章 + 全部组件文案，1400 个不同字符）∪ 源字体里的全部非汉字字符
  （拉丁、标点、符号……），共 2237 字 —— **单文件要自己把整个字体下完，体积就是下载时间**，
  244 KB 比预置常用字的 607 KB 快 2.5 倍。子集只取决于「用到哪些字」，改写旧文章不会改变字体哈希；
  只有文章里出现此前全站没用过的汉字才会变，此时 `check:font` 会在构建阶段拦下来。
  想要「哈希永不变化」的稳妥模式：`python3 scripts/build-fonts.py --with-common`（约 607 KB）。
- **缺字不会静默上线**：`bun run check:font` 在构建前比对站点用字与已发布子集，
  发现子集缺字（且源字体有该字）直接**中断构建**并给出修复命令；
  源字体自己就没有的字只告警（会回退到系统中文字体）。
- **单字重映射到全区间**：`@font-face` 声明 `font-weight: 100 900`，让 400/700/900 的请求全部命中同一份字形，
  避免浏览器伪加粗，保证全站字形一致。
- **代码块保留等宽字体**：`pre/code/kbd/samp` 仍用 `monospace`，这是可读性刚需，不在「全站换字体」范围内。
- **重新裁剪**：换字体或文章里出现了子集外的字时，把新 OTF 放到 `fonts/`，
  执行一次 `python3 scripts/build-fonts.py`，再提交 `public/fonts/`、`src/styles/fonts.css`、
  `src/lib/font-assets.ts`、`scripts/font-charset.json`。

## 环境变量

见 `.env.example`，全部可选：

- `PUBLIC_SITE_URL` —— 站点地址。**未配置时不再回退到 localhost**，此时不生成 `sitemap.xml`、canonical 留空。

## 部署

产物在 `dist/client/`，任意静态托管均可：

- **Vercel**：仓库已带 `vercel.json`（`outputDirectory: dist/client`，`cleanUrls: true`），直接部署即可。
- **Netlify / Cloudflare Pages / 对象存储**：上传 `dist/client/` 目录，索引文档设为 `index.html`。
- **Nginx**：把 `/` 指向 `dist/client`，并对 `/static/` 与 `/fonts/` 加 `immutable` 缓存头。

构建环境需要 bun（或用 node 跑 `scripts/*.ts` 需配 tsx）；构建命令为 `bun run build`，发布目录 `dist/client`。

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

## 飞书内容源（接入准备）

项目计划以飞书作为唯一文章内容来源：

- **多维表格**：文章元数据、发布状态、分类、标签、排序及云文档关联。
- **云文档**：文章正文。
- **飞书云盘**：封面、图片与附件素材。
- **GitHub 仓库**：只保存网站代码、模板、样式、同步器与构建逻辑，不再作为日常文章编辑入口。

### 服务端配置

复制 `.env.example` 中的飞书变量到部署平台的服务端环境变量。至少配置：

- `FEISHU_APP_ID`、`FEISHU_APP_SECRET`：自建应用凭证。
- `FEISHU_BITABLE_APP_TOKEN`、`FEISHU_BITABLE_TABLE_ID`：文章数据库定位信息。
- `FEISHU_DOCUMENT_FIELD`：存放云文档 Token 的列名，默认 `doc_token`。
- `FEISHU_PUBLISHED_STATUS`：已发布状态对应的单选字段值，默认 `已发布`。

**安全要求：** App Secret 和访问令牌只能保存在服务端环境变量/服务端进程内存中；不得使用 `PUBLIC_` 前缀、写入浏览器 bundle、提交到 Git 或打印到日志。应用需要被添加为目标多维表格、云文档和云盘资源的协作者，并申请只读所需的最小权限。

### 当前接入阶段

服务端 OpenAPI 基础层已提供租户 Token 缓存、统一请求客户端、多维表格记录分页、云文档 Block 分页和云盘素材下载接口。运行 `bun run test:feishu` 可在不配置真实凭证的情况下验证分页与 Token 缓存逻辑。\n\n配置凭证后，`bun run sync:feishu` 会读取多维表格、过滤已发布记录、读取云文档 Block、将常见内容块转换为 Markdown，并把引用的图片/附件下载到 `public/feishu-media/`。同步结果写入 `.cache/feishu/content.json` 快照；构建时优先使用快照，若同步失败则保留上次成功快照，没有快照时回退到 `content/*.md`。`.cache/` 与下载素材目录不提交到 Git。

增量同步会读取每篇云文档的 `revision_id`：版本未变化且多维表格记录未修改时，复用快照中的 Markdown 正文并跳过 Block 拉取；素材文件名按 Token 哈希确定，已有文件会直接复用。每次构建仍会分页检查多维表格记录并读取文档版本号。

**快照持久化边界：** 默认快照位于工作区 `.cache/feishu/content.json`，适合本地开发或有持久磁盘的构建环境。Vercel 等临时构建环境不会自动跨部署保留该目录；若要实现跨部署的最后成功快照回退，必须将 `FEISHU_SNAPSHOT_PATH` 指向真实持久卷，或后续接入对象存储适配器。当前未配置持久存储时，干净构建遇到飞书不可用会回退到仓库中的旧 Markdown。\n\n字段名可通过 `FEISHU_STATUS_FIELD`、`FEISHU_FIELD_TITLE`、`FEISHU_FIELD_SLUG`、`FEISHU_FIELD_DATE`、`FEISHU_FIELD_DESCRIPTION`、`FEISHU_FIELD_CATEGORY`、`FEISHU_FIELD_TAGS`、`FEISHU_FIELD_COVER`、`FEISHU_FIELD_VIDEO` 覆盖。默认字段名是常见中文列名，最终应以 `bun run feishu:inspect` 输出的真实字段结构为准。可设置 `FEISHU_SYNC_REQUIRED=true` 让同步失败中断构建；默认策略是保留快照或使用 Markdown 回退。

通用字段映射、发布状态过滤、常见 Docx Block 转换、素材缓存、快照和按文档版本增量同步已接入。现阶段尚未用真实飞书账号验证字段映射与资源权限，网站也尚未正式切换为飞书唯一内容源；原有 Markdown 仍作为无快照时的回退源。

配置完服务端变量后，可运行 `bun run feishu:inspect` 验证应用能否读取目标多维表格。该命令只输出记录数量、字段名和字段值类型，不打印文章正文、访问令牌或应用密钥。
