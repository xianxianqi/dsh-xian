'use strict';
const os = require('os');
const path = require('path');

/** DSH 数据目录：优先 DSH_HOME，其次 ~/.dsh；插件状态放这里，不放在 node_modules 里。 */
function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
}

/** 插件数据目录（状态、证据链、迁移备份）。 */
function dataDir() {
  return path.join(dshHome(), 'dsh-xian');
}

module.exports = { dshHome, dataDir };
