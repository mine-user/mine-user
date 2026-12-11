#!/usr/bin/env bash
#
# AtomGit → GitHub 手动同步脚本（只同步 main 分支，快进式推送）。
#
# 背景：GitHub Actions（Pages 部署 main.yml、音乐快照 music-snapshot.yml）
# 与 Vercel 的 Git 集成只认 GitHub 仓库。日常开发推送 AtomGit 后运行本脚本，
# 把 main 同步到 GitHub，随即自动触发 Pages 部署与 Vercel 生产构建。
#
# 用法（在任意 AtomGit 工作副本内执行）：
#
#   ./tooling/sync-to-github.sh <owner/repo>
#   # 或
#   GITHUB_REPO=<owner/repo> ./tooling/sync-to-github.sh
#   # SSH 方式访问 GitHub（默认 HTTPS）：
#   GITHUB_SSH=1 GITHUB_REPO=<owner/repo> ./tooling/sync-to-github.sh
#
# 行为与安全约束：
#   - 只同步 refs/heads/main，不触碰任何其他分支、标签、Release、Wiki；
#   - 加法式同步：GitHub 没有 main 时创建；有 main 时必须可快进
#     （GitHub main 是 AtomGit main 的祖先），否则拒绝并退出；
#   - 不使用 --mirror / --force，不删除或改写 GitHub 上的任何 ref；
#   - 认证交给本机 git 凭据（SSH key 或 HTTPS credential helper / PAT），
#     本脚本不读取、不存储、不传递任何 token。
#
# 前置条件：GitHub 仓库已存在（可以为空仓库），本机可免交互访问 github.com。
set -euo pipefail

GITHUB_REPO="${1:-${GITHUB_REPO:-}}"

if [[ -z "$GITHUB_REPO" ]]; then
  echo "用法: $0 <owner/repo>   或   GITHUB_REPO=<owner/repo> $0" >&2
  exit 1
fi
if [[ ! "$GITHUB_REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo "错误: GITHUB_REPO 必须是 owner/repo 形式（当前值: $GITHUB_REPO）" >&2
  exit 1
fi

# AtomGit 源：优先取当前仓库 origin（换仓库无需改脚本），否则退回默认项目
ATOMGIT_URL="$(git remote get-url origin 2>/dev/null || true)"
if [[ -z "$ATOMGIT_URL" ]]; then
  ATOMGIT_URL="https://atomgit.com/mine-user/mine-user.git"
fi

if [[ "${GITHUB_SSH:-0}" == "1" ]]; then
  GITHUB_URL="git@github.com:${GITHUB_REPO}.git"
else
  GITHUB_URL="https://github.com/${GITHUB_REPO}.git"
fi

TMP_MIRROR="$(mktemp -d)"
trap 'rm -rf "$TMP_MIRROR"' EXIT

echo "── 初始化临时裸镜像仓库（不在源工作副本内操作）"
git init --quiet --bare "$TMP_MIRROR/mirror.git"

echo "── 从 AtomGit 拉取 main（仅 refs/heads/main，不含 tags / MR refs）"
git -C "$TMP_MIRROR/mirror.git" fetch --quiet --no-tags \
  "$ATOMGIT_URL" '+refs/heads/main:refs/heads/main'
ATOMGIT_OID="$(git -C "$TMP_MIRROR/mirror.git" rev-parse refs/heads/main)"
echo "   AtomGit main = $ATOMGIT_OID"

echo "── 检查 GitHub 侧 main 现状"
GITHUB_OID="$(git -C "$TMP_MIRROR/mirror.git" \
  ls-remote "$GITHUB_URL" refs/heads/main | cut -f1)"

if [[ -z "$GITHUB_OID" ]]; then
  echo "   GitHub 不存在 main（首次同步，将创建）"
elif [[ "$GITHUB_OID" == "$ATOMGIT_OID" ]]; then
  echo "✓ 两端 main 已一致（$ATOMGIT_OID），无需同步"
  exit 0
else
  echo "   GitHub  main = $GITHUB_OID"
  git -C "$TMP_MIRROR/mirror.git" fetch --quiet --no-tags \
    "$GITHUB_URL" '+refs/heads/main:refs/heads/github-main'
  if ! git -C "$TMP_MIRROR/mirror.git" merge-base --is-ancestor \
      refs/heads/github-main refs/heads/main; then
    echo "✗ 同步被拒绝：GitHub main 与 AtomGit main 分叉（非快进）。" >&2
    echo "  GitHub main 含 AtomGit 没有的提交（例如在 GitHub 网页上直接编辑过）。" >&2
    echo "  处理方式：先把 GitHub 侧改动合回 AtomGit main，再重跑本脚本。" >&2
    echo "  确认放弃 GitHub 侧差异时才允许手动 force push（请三思）。" >&2
    exit 1
  fi
fi

echo "── 推送 main → GitHub（快进式，无 force）"
git -C "$TMP_MIRROR/mirror.git" push --quiet "$GITHUB_URL" \
  'refs/heads/main:refs/heads/main'

# 推送成功不能只看退出码：回读远端 OID 做权威校验
VERIFIED_OID="$(git -C "$TMP_MIRROR/mirror.git" \
  ls-remote "$GITHUB_URL" refs/heads/main | cut -f1)"
if [[ "$VERIFIED_OID" != "$ATOMGIT_OID" ]]; then
  echo "✗ 校验失败：GitHub main ($VERIFIED_OID) != AtomGit main ($ATOMGIT_OID)" >&2
  exit 1
fi

echo "✓ 同步完成：GitHub $GITHUB_REPO main = $ATOMGIT_OID"
echo "  接下来自动触发："
echo "  - GitHub Actions：Pages 部署（main.yml）"
echo "  - Vercel：生产构建（已导入该仓库时）"
