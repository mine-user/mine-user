# 双仓架构：GitHub 主仓 + AtomGit 镜像

本项目的 Git 托管为**双仓结构**，方向不可混淆：

```
GitHub 主仓（github.com/<owner>/<repo>）        ← 唯一的开发与部署源
   ├─ push main → GitHub Actions：Pages 部署（main.yml）
   ├─ push main → GitHub Actions：音乐直链快照（music-snapshot.yml，每 6 小时）
   ├─ push main → Vercel Git 集成：生产构建（唯一源站，DCDN 回源它）
   └─ 平台自动同步（只读镜像）
        ▼
AtomGit 镜像仓（atomgit.com/<owner>/<repo>）    ← 面向国内的只读浏览/克隆入口
```

## 关键事实

- **GitHub main 是唯一权威分支**：所有提交、CI 触发、部署都发生在 GitHub。
- **AtomGit 侧是镜像仓库（image repository）**：由平台从 GitHub 自动同步，
  **不接受直接 push**（git push 会返回 403 `This operation is not allowed
  because the repository is an image repository`）。日常开发照常 push GitHub
  即可，无需任何手动同步脚本或反向操作。
- 两条部署链路（Pages 静态站、Vercel+DCDN 主站）共用这一个 main，提交一次
  两处同时更新，内容始终一致。

## 镜像滞后怎么办

镜像同步由 AtomGit 平台侧执行，存在周期性延迟。若 AtomGit 页面落后于 GitHub：

1. 等待平台下一轮自动同步（可在 AtomGit 仓库页查看最近同步时间）；
2. 长时间不跟随时，在 AtomGit 仓库设置里手动触发同步 / 重新导入 GitHub 仓库
   （平台操作，非 git 命令）；
3. **不要**试图往 AtomGit 直接 push——镜像仓只读，且强推镜像会造成两端历史
   分叉。

## 部署链路速查

| 链路 | 触发 | 说明 |
|------|------|------|
| GitHub Pages（静态镜像站） | push main → `main.yml` | 静态导出，`https://<owner>.github.io/<repo>/`；能力差异见 [github-pages-deploy.md](github-pages-deploy.md) |
| Vercel 主站（唯一源站） | push main → Vercel Git 集成 | 完整能力（支付/留言/音乐代理）；配置要点见根 README「部署」 |
| 火山 DCDN 境内加速 | DNS 分线路（无构建动作） | 单域名分流，回源 Vercel；接入清单见 [volcengine-dcdn-setup.md](volcengine-dcdn-setup.md) |

## GitHub 侧一次性配置

1. **Pages**：仓库 Settings → Pages → Source 选「GitHub Actions」；
2. **Environments / Secrets**：`pages-build`（捐赠渠道开关 11 个密钥）与
   `music-snapshot`（`QQ_MUSIC_COOKIE`），清单见
   [github-pages-deploy.md](github-pages-deploy.md)「Secrets 配置」；
3. **Vercel**：导入 GitHub 仓库 → 按根 README「部署」章节配置环境变量
   （`NOTIFY_*` / `WECHAT_*` / `ALIPAY_*` / `DCDN_ORIGIN_SECRET`）→
   Domains 绑定正式域名 → 按 [volcengine-dcdn-setup.md](volcengine-dcdn-setup.md)
   接入 DCDN。
