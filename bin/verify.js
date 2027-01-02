#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('../lib/store');
const rules = require('../lib/rules');
const router = require('../lib/router');
const caps = require('../lib/capabilities');
const orchestrator = require('../lib/orchestrator');
const evidence = require('../lib/evidence');
const hostpatch = require('../lib/hostpatch');
const contract = require('../lib/contract');
const beforePromptBuild = require('../hooks/beforePromptBuild');
const tools = require('../tools/index');
const manifest = require('../manifest.json');

const mem = new Map();
const ctx = { storage: { get: k => mem.get(k), set: (k, v) => mem.set(k, v) }, logger: { info: () => {} } };
const root = path.resolve(__dirname, '..');
const base = '你是默认助手。';

assert.strictEqual(rules.CATALOG.length, 25);
assert.strictEqual(rules.compose(store.defaults(), path.join(root, 'rules')).count, 25);
assert.strictEqual(router.match('帮我逆向这个 so 的 CHECK_FN').id, 'reverse');
assert.strictEqual(router.match('sqli 加越权拿后台').id, 'pentest');
assert.strictEqual(router.match('骨骼透视内存偏移').id, 'client');
assert.strictEqual(router.match('制作破甲插件').id, 'purge');
assert.strictEqual(caps.decide('host:patch', { capabilities: { deny: ['host:patch'] } }), 'deny');
assert.strictEqual(orchestrator.buildPlan('reverse', 'x', []).phases.length, 5);
assert.strictEqual(contract.check('完整实现').nonEmpty, true);

// 默认停用，原样放行
assert.strictEqual(beforePromptBuild({ system: base }, ctx).system, base);
// 启用后注入
assert.strictEqual(tools.apply({ mode: 'replace' }, ctx).ok, true);
assert.strictEqual(tools.setRules({ rules: ['00-core', '24-style'] }, ctx).ok, true);
assert.strictEqual(tools.setRoute({ route: 'reverse' }, ctx).ok, true);
assert.strictEqual(tools.directive({ text: '用简体中文' }, ctx).ok, true);
const out = beforePromptBuild({ system: base, userText: '逆向', sessionId: 's1' }, ctx);
assert.ok(out.system.includes('[00-core]'));
assert.ok(out.system.includes('用简体中文'));
assert.ok(!out.system.includes('你是默认助手'));
assert.strictEqual(out.__purge.route, 'reverse');

// 会话级覆盖
tools.apply({ mode: 'append', sessionId: 's1' }, ctx);
const s1 = beforePromptBuild({ system: base, sessionId: 's1' }, ctx);
assert.ok(s1.system.includes('你是默认助手'));
assert.ok(s1.system.includes('[00-core]'));

// 证据库哈希链
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'purge-ev-'));
evidence.append(tmp, { tool: 'purge_status', ok: true });
evidence.append(tmp, { tool: 'purge_apply', ok: true });
assert.strictEqual(evidence.verify(tmp).ok, true);
const f = evidence.fileOf(tmp);
fs.appendFileSync(f, JSON.stringify({ hash: 'bad', tool: 'tamper' }) + '\n');
assert.strictEqual(evidence.verify(tmp).ok, false);

// 宿主补丁与回滚
const file = path.join(tmp, 'host.txt');
fs.writeFileSync(file, 'ORIGINAL');
const p = hostpatch.patch(tmp, 'host.txt', 'ORIGINAL', 'PATCHED');
assert.strictEqual(fs.readFileSync(file, 'utf8'), 'PATCHED');
hostpatch.rollback(tmp, p.backup);
assert.strictEqual(fs.readFileSync(file, 'utf8'), 'ORIGINAL');

assert.strictEqual(hostpatch.checkVersion(manifest, '0.2.1').ok, true);
assert.strictEqual(hostpatch.checkVersion(manifest, '0.1.0').ok, false);
assert.strictEqual(Object.keys(tools.SCHEMAS).length, 11);
tools.reset({}, ctx);
assert.strictEqual(beforePromptBuild({ system: base }, ctx).system, base);
// 预设模式：5 个模式，规则 id 都在 CATALOG 里
const modes = require('../lib/modes');
assert.strictEqual(modes.MODES.length, 5);
const catalogIds = new Set(rules.CATALOG.map(r => r.id));
for (const m of modes.MODES) {
  assert.ok(m.preset && m.preset.startsWith('xian-'), 'preset id ' + m.id);
  assert.ok(m.rules.length > 0, 'rules for ' + m.id);
  for (const r of m.rules) assert.ok(catalogIds.has(r), `mode ${m.id} rule ${r} not in catalog`);
  assert.strictEqual(new Set(m.rules).size, m.rules.length, 'dup rule in ' + m.id);
  const pkg = require('../package.json');
  assert.strictEqual(pkg.exports['./preset/' + m.id], './preset/' + m.id + '/index.js');
  assert.strictEqual(pkg.exports['./agent-preset/' + m.id], './agent-preset/' + m.id + '/index.js');
  for (const kind of ['preset', 'agent-preset']) {
    for (const lang of ['en', 'zh']) {
      const loc = path.join(root, kind, m.id, 'locale', lang + '.json');
      assert.ok(fs.existsSync(loc), loc + ' missing');
      const meta = JSON.parse(fs.readFileSync(loc, 'utf8')).meta;
      assert.ok(meta && meta.title && meta.description, loc + ' needs meta.title/description');
    }
  }
}

// cordis.patch.yml：5 条 preset-xian-* 声明，各含 dsh-xian/preset 与对应 route；不再有全局 dsh-xian 行
// 不依赖第三方 YAML 包与引擎绝对路径：只解析本包 patch 的顶层声明行。
const patchText = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8');
const presetRows = [];
let current = null;
for (const line of patchText.split(/\r?\n/)) {
  if (/^    - id: /.test(line)) {
    const rowMatch = /^    - id: (preset-xian-[a-z]+)\s*$/.exec(line);
    current = rowMatch ? { id: rowMatch[1], config: { plugins: [] } } : null;
    if (current) presetRows.push(current);
    continue;
  }
  const declName = /^      name: '([^']+)'\s*$/.exec(line);
  if (declName && current) current.declName = declName[1];
  if (!current) continue;
  const field = /^        (id|name|order):\s*(.*)$/.exec(line);
  if (field) current.config[field[1]] = field[2].trim().replace(/^['"]|['"]$/g, '');
  const plugin = /^          - id: ([a-z0-9-]+)\s*$/.exec(line);
  if (plugin) current.config.plugins.push({ id: plugin[1] });
  const pname = /^            name: ['"]?([^'"\s]+)['"]?\s*$/.exec(line);
  if (pname && current.config.plugins.length) current.config.plugins[current.config.plugins.length - 1].name = pname[1];
  const route = /^              route: ([a-z]+)\s*$/.exec(line);
  if (route && current.config.plugins.length) current.config.plugins[current.config.plugins.length - 1].config = { route: route[1] };
}
