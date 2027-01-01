'use strict';
const fs = require('fs');
const path = require('path');
const { dataDir } = require('./paths');

/**
 * 文件型存储，供 Cordis apply() 里没有 ctx.storage.get/set 时使用。
 * 数据落在 $DSH_HOME/dsh-xian/dsh-xian.state.json（不随 node_modules 重装丢失）。
 */
function createFileStorage(_root) {
  const dir = dataDir();
  const file = path.join(dir, 'dsh-xian.state.json');
  return {
    get(key) {
      try {
        const all = JSON.parse(fs.readFileSync(file, 'utf8'));
        return all && Object.prototype.hasOwnProperty.call(all, key) ? all[key] : null;
      } catch (_) {
        return null;
      }
    },
    set(key, value) {
      fs.mkdirSync(dir, { recursive: true });
      let all = {};
      try { all = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) {}
      all[key] = value;
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(all, null, 2), 'utf8');
      fs.renameSync(tmp, file);
    },
  };
}

module.exports = { createFileStorage };
