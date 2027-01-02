'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { atomicWrite } = require('./store');
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
function parseVer(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(v || '').trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [] };
}
function cmpPre(a, b) {
  if (!a.length && !b.length) return 0;
  if (!a.length) return 1;
  if (!b.length) return -1;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i], y = b[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) { if (+x !== +y) return +x > +y ? 1 : -1; }
    else if (xn !== yn) return xn ? -1 : 1;
    else if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
function cmpVersion(a, b) {
  const pa = parseVer(a), pb = parseVer(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return cmpPre(pa.pre, pb.pre);
}
/** 与 DSH 相同的 semver 比较器语义：>=0.2.1-0 <0.5.0-0 这类范围会包含 0.2.2-rc.5。 */
function checkVersion(manifest, actual) {
  const req = manifest.bundle.requires.dsh;
  // 逐段解析 ">=0.2.1-0 <0.5.0-0" 这类复合范围：每段都要满足，不再只看第一段。
  const parts = String(req || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { ok: true, actual, requires: req, pinned: manifest.bundle.pinnedVersion };
  let ok = true;
  for (const part of parts) {
    const m = /^(>=|<=|>|<|=)?\s*([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)$/.exec(part);
    if (!m) continue; // 非 semver 段（如 || 连接）忽略，保持宽容
    const op = m[1] || '=', want = m[2];
    const c = cmpVersion(actual, want);
    const thisOk = op === '>=' ? c >= 0 : op === '<=' ? c <= 0 : op === '>' ? c > 0 : op === '<' ? c < 0 : c === 0;
    if (!thisOk) ok = false;
  }
  return { ok, actual, requires: req, pinned: manifest.bundle.pinnedVersion };
}

function patch(root, rel, from, to) {
  const abs = path.join(root, rel);
  const orig = fs.readFileSync(abs, 'utf8');
  if (!orig.includes(from)) throw new Error(`未找到待替换片段：${rel}`);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const bak = path.join(root, 'data', '.bak', ts, rel);
  atomicWrite(bak, orig);
  const next = orig.replace(from, to);
  atomicWrite(abs, next);
  return { file: rel, backup: bak, before: sha(orig), after: sha(Buffer.from(next)) };
}
function rollback(root, backup) {
  if (!path.isAbsolute(backup)) backup = path.join(root, backup);
  const m = /(?:^|[\\/])\.bak[\\/][^\\/]+[\\/](.+)$/.exec(backup);
  if (!m) throw new Error('备份路径格式不对：' + backup);
  const abs = path.join(root, m[1]);
  const data = fs.readFileSync(backup, 'utf8');
  atomicWrite(abs, data);
  return { restored: abs, sha256: sha(Buffer.from(data)) };
}

module.exports = { sha, cmpVersion, checkVersion, patch, rollback };
