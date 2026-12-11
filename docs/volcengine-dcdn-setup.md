# 火山引擎 DCDN 单域名接入清单

访客始终访问同一个域名（`https://www.example.com`）；境内流量由 DNS 中国内地
线路导入火山引擎 DCDN，DCDN 回源 Vercel；境外访客直连 Vercel。**Vercel 是唯一
源站**，DCDN 只做境内节点的缓存与动态加速，不运行代码。单域名分流由 DNS 分线路
完成，应用层不做地域判定与跳转（架构原理见 README「架构总览」）。

```
访客（始终访问 https://www.example.com）
  │
  ▼
云解析 DNS（智能解析，同一主机名分线路）
  ├─ 中国内地线路 ──► 火山引擎 DCDN ──回源 HTTPS──► Vercel（唯一源站）
  ├─ 全球（不含中国内地）────────────────────────► Vercel
  └─ 默认线路 ──────────────────────────────────► Vercel（兜底 + 证书校验）
```

代码侧已实现的能力（无需再改）：

| 能力 | 代码位置 |
|------|----------|
| 缓存头（SW 永不缓存、API no-store） | `src/config/site/cdn.ts` → `next.config.ts` `headers()` |
| DCDN 回源头约定（`x-dcdn-client-ip` / `x-dcdn-origin-auth`） | `src/config/site/cdn.ts` `SITE_DCDN_ORIGIN` |
| 回源鉴权后的访客真实 IP 识别 | `src/lib/http/client-ip.ts` |
| 裸域 308 补 www、UA 兜底跳转（`no-store` 防缓存污染） | `src/proxy.ts` |

---

## 前置条件

- [ ] 域名已完成 **ICP 备案**（加速区域含中国大陆时，工信部要求）
- [ ] 域名 NS 托管在**火山云解析（DNSPod/veDNS）**或任何支持「按线路解析」的
      DNS 服务商（下方记录表按火山云解析的线路名书写，其它服务商等价映射）
- [ ] GitHub 仓库已就绪、Vercel 已导入并部署成功（见
      [atomgit-github-sync.md](atomgit-github-sync.md)）
- [ ] `src/config/site/identity.ts` 的 `SITE_URL` 为最终正式域名（回调地址按它拼接）

## 第 1 步：Vercel 绑定域名

项目 → Settings → Domains 添加 `www.example.com` 与裸域 `example.com`
（裸域选「Redirect to www」，由 `src/proxy.ts` 输出 308）。

记下 Vercel 给出的解析值（后续 DNS 用）：

| 类型 | 值（以控制台为准） |
|------|--------------------|
| CNAME（子域） | `cname.vercel-dns.com` |
| A（裸域，76.76.21.21 等以控制台为准） | Vercel Domains 页给出 |

## 第 2 步：配置回源鉴权串（Vercel 侧）

```bash
openssl rand -hex 32
```

把生成的串填入 Vercel → Settings → Environment Variables：

| 变量名 | 作用域 | 值 |
|--------|--------|----|
| `DCDN_ORIGIN_SECRET` | Production / Preview / Development | 上一步的随机串 |

保存后**重新部署一次**（环境变量在构建期读入，不重新部署不生效）。未配置时
功能照常，只是境内访客 IP 会被识别为 DCDN 节点 IP（限流与微信下单 IP 会按
节点合并）。

## 第 3 步：DCDN 控制台添加加速域名（www）

DCDN 控制台 → 域名管理 → 添加域名，加速区域选 **仅中国内地**：

| 配置项 | 值 | 说明 |
|--------|----|------|
| 加速域名 | `www.example.com` | 与正式域名一致 |
| 源站类型 | 域名 | 填 `cname.vercel-dns.com`（Vercel 的 CNAME 目标） |
| 回源协议 | HTTPS，端口 443 | Vercel 只在 HTTPS 上服务正式域名 |
| 回源 Host | `www.example.com` | **必须**是正式域名，否则 Vercel 不知道路由到哪个项目 |
| 回源 SNI | 开启，值 = 回源 Host | Vercel 按 SNI 选证书，缺失会握手失败 |
| HTTPS 证书 | 上传或申请 `www.example.com` 证书，开启强制 HTTPS | DCDN 节点直接面对境内访客 |
| 回源 HTTP 请求头 | `x-dcdn-client-ip` = `${client_ip}`<br>`x-dcdn-origin-auth` = 第 2 步的鉴权串 | 与 `src/config/site/cdn.ts` `SITE_DCDN_ORIGIN` 的约定一一对应 |
| 缓存规则 | **遵循源站**；兜底规则对 `/api/*`、`/service-worker/sw.js` 设为不缓存 | 源站已按路径写好缓存头（见 README「CDN 缓存策略」） |
| 缓存键 | 保留完整查询参数 | RSC 请求依赖 `?_rsc=` 区分 |
| 智能压缩 | 开启 Gzip / Brotli | 与源站压缩不冲突 |
| 动态加速 | 开启 | HTML / RSC / API 不缓存，走动态加速链路回源 |

记录 DCDN 分配的 CNAME（形如 `www.example.com.xxx.vedcdnlb.com`，以控制台为准）。

## 第 4 步：DCDN 添加裸域加速域名

裸域再添加一个加速域名，参数与第 3 步一致，仅两处不同：
加速域名填 `example.com`、回源 Host 填 `example.com`。记录其分配的 CNAME。

## 第 5 步：DNS 智能解析分线路

| 主机记录 | 线路 | 类型 | 记录值 |
|----------|------|------|--------|
| `www` | 中国内地 | CNAME | 第 3 步的 DCDN CNAME |
| `www` | 全球（不含中国内地） | CNAME | `cname.vercel-dns.com` |
| `www` | 默认 | CNAME | `cname.vercel-dns.com`（兜底） |
| `@` | 中国内地 | CNAME | 第 4 步的 DCDN CNAME |
| `@` | 全球（不含中国内地） | A | Vercel 裸域 A 记录 |
| `@` | 默认 | A | 同上（再由应用 308 补 www） |

硬约束：

- **默认线路必须指向 Vercel**——Vercel 签发 / 续期证书从境外校验域名，默认线路
  指到 DCDN 会导致证书过期；
- 同一线路内不要放两个值（那是按权重轮询，不是分流）；
- 免费版 TTL 最小 600 秒，改完等 10 分钟再验证；
- `@` 不要用「URL 转发」类型（走默认线路、无法配合分线路），解析记录 +
  应用层 308 归一化即可。

## 第 6 步：部署后验证

```bash
# 1. 源站缓存头（路径换成实际构建产物中的 woff2 路径）
#    grep -oh '/_next/static/media/[^"]*\.woff2' .next/static/**/*.css | head -1
curl -sI "https://www.example.com/<woff2 路径>" | grep -i cache-control
# 期望：public, max-age=31536000, immutable

curl -sI https://www.example.com/service-worker/sw.js | grep -i cache-control
# 期望：no-cache, no-store, must-revalidate

curl -sI https://www.example.com/api/donate/config | grep -i cache-control
# 期望：no-store

# 2. DNS 分线路生效（EDNS Client Subnet 模拟境内外视角）
dig +subnet=114.114.114.114 www.example.com +short   # 境内视角：DCDN CNAME
dig +subnet=8.8.8.8 www.example.com +short           # 境外视角：cname.vercel-dns.com

# 3. 境内链路确实经过 DCDN（在境内机器执行；重复请求后 age 递增说明命中缓存）
curl -sI "https://www.example.com/<woff2 路径>" | grep -i "^server\|^via\|^age"

# 4. 单域名无跳转（境内/境外地址栏始终是同一个域名）
#    浏览器 DevTools → Network：无跨域 30x，Location 均为同域

# 5. 裸域补 www
curl -sI -H "Host: example.com" https://www.example.com/ | grep -i "^HTTP\|^location"
# 期望：308 → https://www.example.com/
```

浏览器侧：境内网络打开站点，DevTools → Network 确认静态资源响应带 DCDN 节点
标识（server / via 头）；`/service-worker/sw.js` 永远不是 from disk cache。

## 故障排查

| 现象 | 排查方向 |
|------|----------|
| 境内访问 421 / 404 / 证书错误 | DCDN 回源 Host 与 SNI 必须是正式域名；源站填 Vercel CNAME 目标，协议 HTTPS |
| 境内页面内容滞后于境外 | DCDN 缓存了 HTML：缓存规则改「遵循源站」，不要对 `/*` 设强制 TTL；改完去「刷新预热」刷新目录 |
| `/service-worker/sw.js` 新版本推不下去 | 响应头必须 `no-cache, no-store`；DCDN 对该路径加「不缓存」兜底规则 |
| 境内限流误伤 / 微信下单 IP 是节点 IP | `DCDN_ORIGIN_SECRET` 未配置或与回源头 `x-dcdn-origin-auth` 不一致；或缺 `x-dcdn-client-ip: ${client_ip}` |
| Vercel 证书续期失败 | DNS 默认线路必须指向 Vercel，不能也指向 DCDN |
| 境外访客走了 DCDN（慢） | 免费版境内 NS 的 ECS 偏差，内容一致仅多绕一跳；可用 `dig +subnet=8.8.8.8` 复核 |
| DNS 改了不生效 | 免费 TTL ≥ 600 秒，等 10 分钟后用 `dig +subnet` 复核 |
| 改配置境内不生效 | 配置构建期求值：先重新部署 Vercel，再在 DCDN 控制台刷新缓存 |
