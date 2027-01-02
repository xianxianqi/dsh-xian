#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const hostpatch = require('../lib/hostpatch');
const manifest = require('../manifest.json');
const { dataDir } = require('../lib/paths');
const args = process.argv.slice(2);
const root = path.resolve(__dirname, '..');

/** 读当前 DSH 运行时版本：DSH_VERSION 环境变量 > 相邻的 @deepseek-ai/dsh 包版本。 */
function detectDshVersion() {
  if (process.env.DSH_VERSION) return process.env.DSH_VERSION;
  const candidates = [
    path.resolve(root, '..', '@deepseek-ai', 'dsh', 'package.json'),
    path.resolve(root, '..', '..', '@deepseek-ai', 'dsh', 'package.json'),
    path.resolve(path.dirname(process.execPath), '..', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'),
    '/opt/dsh/nodejs-project/node_modules/@deepseek-ai/dsh/package.json',
  ];
  // 也可从 PATH 里的 dsh 兜底探测
  try {
    const out = require('child_process').execSync('command -v dsh', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (out) {
      const dir = path.dirname(fs.realpathSync(out));
      candidates.push(path.join(dir, '..', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
      candidates.push(path.join(dir, '..', '..', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
    }
  } catch (_) { /* 无 dsh 命令 */ }
  for (const file of candidates) {
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8')).version;
      if (typeof v === 'string' && v) return v;
    } catch (_) { /* 试下一个 */ }
  }
  return null;
}

if (args.includes('--rollback')) {
  const backup = args[args.indexOf('--rollback') + 1];
  if (!backup || !fs.existsSync(backup)) throw new Error('备份文件不存在：' + backup);
  console.log(hostpatch.rollback(root, backup));
  process.exit(0);
}

const actual = detectDshVersion();
const requires = manifest.bundle.requires.dsh;
console.log('要求范围：', requires);
if (actual) {
  const versionCheck = hostpatch.checkVersion(manifest, actual);
  console.log('版本核对：', versionCheck);
  if (!versionCheck.ok) {
    console.warn(`当前 DSH ${actual} 不在支持区间（${requires}）；请先备份，再换用匹配的 DSH 版本。`);
    process.exitCode = 1;
  }
} else {
  console.warn('未检测到 DSH 版本（可设 DSH_VERSION=x.y.z 再运行）；跳过版本核对。');
}

const srcState = path.join(dataDir(), 'dsh-xian.state.json');
if (fs.existsSync(srcState)) {
  const bak = path.join(dataDir(), '.bak', `migrated-${Date.now()}.json`);
  store.atomicWrite(bak, fs.readFileSync(srcState, 'utf8'));
  console.log('检测到旧设置，已原地备份并迁移：', bak);
}

console.log('');
console.log('安装方式（DSH 官方 CLI，在任意目录执行）：');
console.log('  dsh plugin --profile <profile> add <本包目录或 tgz 路径>');
console.log('  例：dsh plugin --profile web add ' + root);
console.log('装好后：重启 DSH，在模式下拉里选「逆向 / 渗透 / 客户端 / 破甲 / 通用」之一。');
console.log('一次只装这一个插件；若面板未显示「已加载」，先查 profile 的 dsh.profile.bundles 是否含 dsh-xian。');
console.log('回滚：node bin/install.js --rollback <备份路径>，或调用 purge_reset。');
