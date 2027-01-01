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
console.log('dsh-xian v2.0.0: ALL CHECKS PASSED');
