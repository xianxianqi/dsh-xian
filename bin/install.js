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
const target = process.env.DSH_HOME || '[DSH_HOME]';
if (args.includes('--rollback')) {
  const backup = args[args.indexOf('--rollback') + 1];
  if (!backup || !fs.existsSync(backup)) throw new Error('备份文件不存在：' + backup);
  console.log(hostpatch.rollback(root, backup));
  process.exit(0);
}
const versionCheck = hostpatch.checkVersion(manifest, process.env.DSH_VERSION || '0.2.1');
console.log('版本核对：', versionCheck);
if (!versionCheck.ok) console.warn('当前 DSH 版本不在支持区间；请钉死到 ' + versionCheck.pinned + ' 或先备份后升级。');
const srcState = path.join(dataDir(), 'dsh-xian.state.json');
if (fs.existsSync(srcState)) {
  const bak = path.join(dataDir(), '.bak', `migrated-${Date.now()}.json`);
  store.atomicWrite(bak, fs.readFileSync(srcState, 'utf8'));
  console.log('检测到旧设置，已原地备份并迁移：', bak);
}
console.log(`安装目标：${target}/plugins/${manifest.id}`);
console.log('一次只装这一个插件；装完重启 DSH，若面板未显示已加载先查 bundle 声明。');
console.log('回滚：node bin/install.js --rollback <备份路径>，或调用 purge_reset。');
