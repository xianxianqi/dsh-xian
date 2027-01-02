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
  const rowMatch = /^    - id: (preset-xian-[a-z]+)\s*$/.exec(line);
  if (rowMatch) { current = { id: rowMatch[1], config: { plugins: [] } }; presetRows.push(current); continue; }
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
const globalRow = /^    - id: dsh-xian\s*$/m.test(patchText);
assert.strictEqual(presetRows.length, 5);
assert.ok(!globalRow, 'global dsh-xian row must be gone');
for (const row of presetRows) {
  const c = row.config;
  const xp = c.plugins.find(p => p.name && p.name.startsWith('dsh-xian/preset'));
  assert.ok(xp, row.id + ' has dsh-xian/preset row');
  const mode = modes.get(xp.config.route);
  assert.ok(mode, 'route ' + xp.config.route);
  assert.strictEqual(xp.name, 'dsh-xian/preset/' + mode.id);
  assert.strictEqual(c.id, mode.preset);
  assert.strictEqual(Number(c.order), mode.order);
  assert.strictEqual(row.declName, 'dsh-xian/agent-preset/' + mode.id);
  assert.ok(c.plugins.some(p => p.id === 'persona'), row.id + ' has persona');
  assert.ok(c.plugins.some(p => p.id === 'tool-bash'), row.id + ' has tool-bash');
}

// preset.js：用假 ctx 加载，注册该模式的 section 与 11 个工具
const presetPlugin = require('../preset');
function fakeCtx() {
  const sections = new Map(); const registered = [];
  return {
    sections, registered,
    logger: { info: () => {}, warn: () => {} },
    systemPrompt: { section: s => { sections.set(s.name, s); return () => {}; } },
    tools: { register: d => { registered.push(d); return () => {}; } },
    on: () => () => {},
  };
}
const fctx = fakeCtx();
presetPlugin.apply(fctx, { route: 'reverse' });
assert.ok(fctx.sections.has('dsh-xian:reverse:rules'));
assert.strictEqual(fctx.registered.length, 11);
const revText = fctx.sections.get('dsh-xian:reverse:rules').text();
assert.ok(revText.includes('[00-core]') && revText.includes('[11-reverse]'));
assert.ok(!revText.includes('[20-pentest]'));
const st = fctx.registered.find(d => d.name === 'purge_status');
const stResult = st.execute({});
if (stResult && typeof stResult.then === 'function') {
  stResult.then(r => { assert.strictEqual(r.route, 'reverse'); assert.strictEqual(r.preset, 'xian-reverse'); });
}
// 未知 route 必须抛错
assert.throws(() => presetPlugin.apply(fakeCtx(), { route: 'nope' }), /未知模式/);

console.log(`dsh-xian v${manifest.version}: ALL CHECKS PASSED`);
