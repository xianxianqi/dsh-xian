#!/usr/bin/env bash
# dsh-xian 一键打包脚本（仓库根目录即包本身）。
# 用法：bash pack-dsh-purge-ultimate.sh
# 先在当前仓库跑离线自检，再把整包打成 dsh-xian.dsh-plugin.tgz 并解压复验。
set -euo pipefail
if [ ! -f package.json ] || [ ! -f bin/verify.js ]; then
  echo "请在 dsh-xian 仓库根目录运行（需要 package.json 与 bin/verify.js）" >&2
  exit 1
fi
chmod +x bin/*.js
echo "=== 离线自检 ==="
node bin/verify.js
echo "=== 打包 .tgz ==="
OUT="dsh-xian.dsh-plugin.tgz"
STAGE="$(mktemp -d)"
mkdir -p "$STAGE/dsh-xian"
tar -cf - --exclude='./.git' --exclude='./data' --exclude='./*.tgz' . | tar -xf - -C "$STAGE/dsh-xian"
tar -czf "$OUT" -C "$STAGE" dsh-xian
rm -rf "$STAGE"
echo "=== 解压复验 ==="
TMPD="$(mktemp -d)"
tar -xzf "$OUT" -C "$TMPD"
node "$TMPD/dsh-xian/bin/verify.js"
sha256sum "$OUT"
echo "完成：$OUT"
