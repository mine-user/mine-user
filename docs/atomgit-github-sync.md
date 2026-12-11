# AtomGit → GitHub 同步指南

代码主仓托管在 AtomGit（`atomgit.com/<owner>/<repo>`），但 GitHub Actions
（Pages 部署 `main.yml`、音乐快照 `music-snapshot.yml`）与 Vercel 的 Git 集成
只认 GitHub 仓库。因此采用「AtomGit 开发 + 手动同步 GitHub」的双仓结构：

```
git push（AtomGit main，开发主仓）
        │
        ▼  ./tooling/sync-to-github.sh <owner/repo>
GitHub main（部署触发仓）
        ├─► GitHub Actions：main.yml 部署 GitHub Pages（静态导出）
        ├─► GitHub Actions：music-snapshot.yml 每 6 小时快照 VIP 直链
        └─► Vercel Git 集成：自动生产构建（唯一源站，DCDN 回源它）
```

同步是**加法式**的：只同步 `main`、只允许快进、不碰任何其他分支 / 标签 /
Release，也不会动 GitHub 上已有的内容（完整约束见脚本头注释）。

## 一次性准备

1. **GitHub 仓库**：创建与 AtomGit 同名的空仓库（**不要**勾选初始化
   README / license / .gitignore，避免产生无关首提交导致后续快进校验失败）。
2. **本机凭据**（脚本不传递任何 token，认证交给 git 本身）：
   - SSH：`ssh-keygen` + 在 GitHub 添加公钥（脚本加 `GITHUB_SSH=1`）；
   - HTTPS：Personal Access Token（repo 权限）存入 credential helper，
     `git config --global credential.helper store` 后首次推送时输入一次。
3. **GitHub Pages**：仓库 Settings → Pages → Build and deployment → Source 选
   **「GitHub Actions」**（不选会部署失败）。
4. **Secrets / Environments**：按
   [github-pages-deploy.md](github-pages-deploy.md)「Secrets 配置」创建
   `pages-build`（捐赠渠道开关 11 个密钥）与 `music-snapshot`（`QQ_MUSIC_COOKIE`）
   两个 Environment secrets。
5. **Vercel**：Add New Project → Import 该 GitHub 仓库 → 按根 README「部署」
   章节配置环境变量（`NOTIFY_*`、`WECHAT_*`、`ALIPAY_*`、`DCDN_ORIGIN_SECRET`）
   → Domains 绑定正式域名。DCDN 接入见
   [volcengine-dcdn-setup.md](volcengine-dcdn-setup.md)。

## 日常操作

```bash
git push                                   # 1. 照常推 AtomGit
./tooling/sync-to-github.sh <owner/repo>   # 2. 同步到 GitHub
```

同步成功后 GitHub Actions 立即开始 Pages 部署，Vercel 检测到新提交自动构建发布
（境内无需单独部署，DCDN 回源的就是这个 Vercel 生产部署）。

可以加个 shell 别名省事：

```bash
alias sync-site='GITHUB_REPO=<owner/repo> ~/path/to/repo/tooling/sync-to-github.sh'
```

## 脚本行为速查

| 场景 | 行为 |
|------|------|
| GitHub 无 main（空仓库） | 直接创建式推送 |
| GitHub main 是 AtomGit main 的祖先（正常落后） | 快进推送 |
| 两端 main 一致 | 提示无需同步，退出 0 |
| GitHub main 分叉（如 GitHub 网页上直接编辑过） | **拒绝同步**并给出处理指引 |
| 仓库不存在 / 凭据无效 | git 报错退出（脚本不重试、不降级） |
| 其他分支、tags、Release、Wiki | 完全不触碰 |

推送完成后脚本会回读 GitHub 的 main OID 与 AtomGit 比对，一致才报告成功——
不看 push 退出码下结论。

## 验证

```bash
# Pages 部署状态（或网页：仓库 → Actions）
GITHUB_REPO=<owner/repo> ./tooling/sync-to-github.sh   # 一致时幂等退出
git ls-remote https://github.com/<owner>/<repo>.git refs/heads/main
```

- **Pages**：仓库 → Actions → `Deploy Next.js to GitHub Pages` 绿勾 →
  `https://<owner>.github.io/<repo>/` 可访问；
- **Vercel**：dashboard → 项目 → Deployments 出现对应最新提交；
- **境内**：DCDN 回源 Vercel 生产部署，内容与境外一致（见
  [volcengine-dcdn-setup.md](volcengine-dcdn-setup.md) 第 6 步验证）。

## 常见问题

- **认证失败**（`Authentication failed` / `Permission denied`）：HTTPS 检查
  credential helper 是否缓存了 PAT；SSH 检查 `ssh -T git@github.com`，并用
  `GITHUB_SSH=1` 重跑。
- **分叉被拒绝**：GitHub main 上有 AtomGit 没有的提交。先在本地
  `git fetch <github-url> main` 把差异合回 AtomGit main 再同步；确认要丢弃
  GitHub 侧差异时才手动 force push（三思）。
- **Pages 部署失败**：确认 Pages Source 是「GitHub Actions」、`pages-build`
  environment 的 secrets 配齐（见 github-pages-deploy.md）；构建日志在 Actions 页。
- **Vercel 没有自动构建**：确认 Vercel 项目的 Git 集成连的是这个 GitHub 仓库，
  Production Branch 是 `main`。
- **忘跑脚本**：GitHub 侧就不会有任何动作（Actions / Vercel 均以 GitHub main
  为准），补跑一次脚本即可追平。
