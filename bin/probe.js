#!/usr/bin/env node
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
function run(cmd) {
  try { return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch (_) { return null; }
}
const version = run('dsh --version') || run('deepseek-harness --version') ||
  run('npm list -g @deepseek-ai/dsh --depth=0') || null;
const candidates = [
  process.env.DSH_HOME, path.join(os.homedir(), '.dsh'), path.join(os.homedir(), '.dsh-fish'),
  path.join(os.homedir(), '.config', 'dsh'), path.join(os.homedir(), 'AppData', 'Roaming', 'dsh')
].filter(Boolean);
const profiles = candidates.filter(p => fs.existsSync(p)).map(p => ({
  path: p,
  plugins: fs.existsSync(path.join(p, 'plugins')) ? 'plugins/' : '(无 plugins 目录)',
  data: fs.existsSync(path.join(p, 'data')) ? 'data/' : '(无 data 目录)'
}));
console.log(JSON.stringify({ dshVersion: version, profiles,
  env: { DSH_HOME: process.env.DSH_HOME || null, DSH_VERSION: process.env.DSH_VERSION || null } }, null, 2));
