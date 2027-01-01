#!/usr/bin/env bash
# dsh-xian 2.1.0 一键打包脚本：从当前目录还原 dsh-xian/ 并生成 dsh-xian.dsh-plugin.tgz。
# 用法：bash pack-dsh-purge-ultimate.sh
# 说明：仓库本身即完整源码；本脚本为独立分发时的离线重建入口。
set -euo pipefail
ROOT="${1:-dsh-xian}"
if [ -d "$ROOT" ] && [ -f "$ROOT/package.json" ]; then
  echo "已存在 $ROOT，直接校验并打包"
else
  echo "请先从 GitHub 仓库 https://github.com/xianxianqi/dsh-xian 获取源码并确保 $ROOT 目录完整"
  exit 1
fi
chmod +x "$ROOT"/bin/*.js
echo "=== 离线自检 ==="
node "$ROOT/bin/verify.js"
echo "=== 打包 .tgz ==="
tar -czf "${ROOT}.dsh-plugin.tgz" "$ROOT"
echo "=== 解压复验 ==="
TMPD="$(mktemp -d)"
tar -xzf "${ROOT}.dsh-plugin.tgz" -C "$TMPD"
node "$TMPD/$ROOT/bin/verify.js"
sha256sum "${ROOT}.dsh-plugin.tgz"
echo "完成：${ROOT}.dsh-plugin.tgz"
