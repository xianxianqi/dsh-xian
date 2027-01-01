'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { atomicWrite } = require('./store');
const fileOf = dir => path.join(dir, 'evidence.jsonl');
function append(dir, entry) {
  const f = fileOf(dir);
  let prev = '', existing = '';
  if (fs.existsSync(f)) {
    existing = fs.readFileSync(f, 'utf8');
    const lines = existing.trim().split('\n').filter(Boolean);
    if (lines.length) prev = JSON.parse(lines[lines.length - 1]).hash;
  }
  const rec = Object.assign({ ts: new Date().toISOString() }, entry);
  const hash = crypto.createHash('sha256').update(prev + JSON.stringify(rec)).digest('hex');
  atomicWrite(f, existing + JSON.stringify(Object.assign({ hash }, rec)) + '\n');
  return Object.assign({ hash }, rec);
}
function verify(dir) {
  const f = fileOf(dir);
  if (!fs.existsSync(f)) return { ok: true, count: 0 };
  const lines = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean);
  let prev = '';
  for (let i = 0; i < lines.length; i++) {
    const rec = JSON.parse(lines[i]);
    const { hash, ...body } = rec;
    const expect = crypto.createHash('sha256').update(prev + JSON.stringify(body)).digest('hex');
    if (hash !== expect) return { ok: false, brokenAt: i, expect, got: hash };
    prev = hash;
  }
  return { ok: true, count: lines.length };
}
module.exports = { fileOf, append, verify };
