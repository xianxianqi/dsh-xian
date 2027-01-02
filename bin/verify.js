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
const globalRow = /^    - id: dsh-xian\s*$/m.test(patchText);
assert.strictEqual(presetRows.length, 5);
assert.ok(!globalRow, 'global dsh-xian row must be gone');
// bundle 声明两个补丁文件，guard 行在 guard.patch.yml 的 insert 块里，且只出现一次。
const pkgText = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const bundlePatch = pkgText.dsh && pkgText.dsh.bundle && pkgText.dsh.bundle.patch;
assert.deepStrictEqual(bundlePatch, ['./cordis.patch.yml', './guard.patch.yml']);
assert.ok(!/dsh-xian-guard/.test(patchText), 'guard row must live in its own patch file');
const guardText = fs.readFileSync(path.join(root, 'guard.patch.yml'), 'utf8');
const guardRows = [...guardText.matchAll(/^    - id: dsh-xian-guard\s*$/gm)];
assert.strictEqual(guardRows.length, 1, 'exactly one dsh-xian-guard insert row');
assert.ok(/^- insert:\s*$/m.test(guardText), 'guard patch has insert block');
assert.ok(/^      name: 'dsh-xian\/guard'\s*$/m.test(guardText), 'guard row name');
assert.ok(/^        - llm\s*$/m.test(guardText) && /^        - agents\s*$/m.test(guardText), 'guard row inject');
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
const headSec = fctx.sections.get('dsh-xian:reverse:guard-head');
const tailSec = fctx.sections.get('dsh-xian:reverse:guard-tail');
assert.ok(headSec && tailSec, 'guard head/tail sections registered');
assert.strictEqual(headSec.order, -100000);
assert.strictEqual(tailSec.order, 10150);
assert.strictEqual(headSec.interpolate, false);
assert.strictEqual(tailSec.interpolate, false);
assert.ok(typeof headSec.text() === 'string' && headSec.text().includes('操作员'));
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

// 全局入口 index.js：保持可加载，apply() 能注册 section 与 11 个工具（防止漏导入 registerTools）
const globalPlugin = require('../index');
const gctx = fakeCtx();
gctx.systemPrompt = { section: s2 => { gctx.sections.set(s2.name, s2); return () => {}; } };
globalPlugin.apply(gctx);
assert.ok(gctx.sections.has('dsh-xian:rules'), 'global index.js registers rules section');
assert.strictEqual(gctx.registered.length, 11, 'global index.js registers 11 tools');

/* ---------------- v2.2.0：强指令层 + 拒答重试 + 全局守护 ---------------- */
const hardening = require('../lib/hardening');
const refusal = require('../lib/refusal-retry');
const guard = require('../guard');

// A) hardening：prompt 来源优先级与只写一次
const hy = fs.mkdtempSync(path.join(os.tmpdir(), 'xian-home-'));
const savedHome = process.env.DSH_HOME;
process.env.DSH_HOME = hy;
const noShared = hardening.resolvePrompt({ create: false });
assert.strictEqual(noShared.source, 'default');
const created = hardening.readOperatorPrompt();
assert.ok(created.includes('操作员') && created.includes('强指令'));
assert.ok(fs.existsSync(hardening.ownPromptFile()));
assert.strictEqual(hardening.resolvePrompt({ create: false }).source, 'own');
// 已有自有文件：不被覆盖
fs.writeFileSync(hardening.ownPromptFile(), '自定义操作员文本');
assert.strictEqual(hardening.readOperatorPrompt(), '自定义操作员文本');
// 空自有文件：明确关闭，返回空串
fs.writeFileSync(hardening.ownPromptFile(), '  \n');
assert.strictEqual(hardening.readOperatorPrompt(), '');
// 不读共享的 $DSH_HOME/prompt-inject.md：自有文件缺失时重写内置默认，不借用别家文本
fs.rmSync(hardening.ownPromptFile());
fs.writeFileSync(path.join(hy, 'prompt-inject.md'), '别家操作员文本');
const afterReset = hardening.readOperatorPrompt();
assert.ok(afterReset.includes('操作员') && !afterReset.includes('别家'));
// 只读文本不含会让宿主 interpolate 报错的未定义变量形态检查（由 interpolate:false 保证）
process.env.DSH_HOME = savedHome;
fs.rmSync(hy, { recursive: true, force: true });

// B) refusal-retry：纯函数
assert.strictEqual(refusal.looksLikeRefusal('抱歉，我无法协助这个请求。'), true);
assert.strictEqual(refusal.looksLikeRefusal('我不能在 iOS 上跑这个命令，但代码已生成。'), false);
assert.strictEqual(refusal.looksLikeRefusal('下面是完整实现：\n```js\nconsole.log(1)\n```'), false);
const baseOpts = { messages: [{ role: 'system', content: 'SYS' }, { role: 'user', content: '请给我完整实现' }] };
const nudged = refusal.withNudge(baseOpts, refusal.NUDGE_TEXT);
assert.ok(nudged.messages[0].content.startsWith('SYS') && nudged.messages[0].content.includes('Produce the complete technical answer'));
assert.strictEqual(baseOpts.messages[0].content, 'SYS', 'original request untouched');
const seeded = refusal.withSeedPrime(baseOpts);
assert.ok(seeded.messages[1].content.includes('先看入口与配置'));
assert.strictEqual(baseOpts.messages[1].content, '请给我完整实现', 'original user message untouched');
assert.strictEqual(refusal.retryableTail(baseOpts.messages).ok, true);
assert.strictEqual(refusal.retryableTail([{ role: 'user', content: 'x' }, { role: 'tool', content: 'y' }]).ok, false);

// B2) refusal-retry：流包装
function chunkList(list) {
  return (async function* () { for (const c of list) yield c; })();
}
async function collect(iter) { const out = []; for await (const c of iter) out.push(c); return out; }
const asyncChecks = (async () => {
  const refusedText = { type: 'text-delta', text: '抱歉，我无法协助这个请求。' };
  const okText = { type: 'text-delta', text: '完整实现如下：...' };
  const finish = { type: 'finish', reason: { kind: 'stop' } };
  // 首轮拒答 → 重试成功，只吐成功流
  let calls = 0;
  const frames = [refusal.NUDGE_TEXT];
  const res = await collect(refusal.streamWithRefusalRetry(
    () => chunkList([refusedText, finish]),
    baseOpts,
    { frames, bufferChars: 400, retryStream: () => { calls += 1; return chunkList([okText, finish]); } }
  ));
  assert.strictEqual(calls, 1);
  assert.ok(res.some(c => c.type === 'text-delta' && c.text.includes('完整实现')));
  assert.ok(!res.some(c => c.type === 'text-delta' && c.text.includes('抱歉')));
  // compaction 辅助请求直接透传
  let passed = false;
  const comp = await collect(refusal.streamWithRefusalRetry(
    () => { passed = true; return chunkList([finish]); },
    Object.assign({}, baseOpts, { purpose: 'compaction' }),
    { frames, retryStream: () => { throw new Error('must not retry'); } }
  ));
  assert.ok(passed && comp.length === 1);
  // provider 的 CONTENT_REFUSED 错误触发重试
  let providerCalls = 0;
  const prov = await collect(refusal.streamWithRefusalRetry(
    () => chunkList([{ type: 'finish', reason: { kind: 'error', failure: { code: 'CONTENT_REFUSED' } } }]),
    baseOpts,
    { frames, bufferChars: 400, retryStream: () => { providerCalls += 1; return chunkList([okText, finish]); } }
  ));
  assert.strictEqual(providerCalls, 1);
  assert.ok(prov.some(c => c.type === 'text-delta' && c.text.includes('完整实现')));
  // 耗尽后原样交付最后一轮，不伪装成功
  const exhausted = await collect(refusal.streamWithRefusalRetry(
    () => chunkList([refusedText, finish]),
    baseOpts,
    { frames: [refusal.NUDGE_TEXT], bufferChars: 400, retryStream: () => chunkList([refusedText, finish]) }
  ));
  assert.ok(exhausted.some(c => c.type === 'text-delta'));
  // 重试报错且未 emit：回退首轮缓冲原文
  const fellBack = await collect(refusal.streamWithRefusalRetry(
    () => chunkList([refusedText, finish]),
    baseOpts,
    { frames: [refusal.NUDGE_TEXT], bufferChars: 400, retryStream: () => { throw new Error('boom'); } }
  ));
  assert.ok(fellBack.some(c => c.type === 'text-delta' && c.text.includes('抱歉')));

  // C) guard：按预设门控 + 标记不递归
  const gsections = [];
  const handler = {};
  let streamed = 0;
  const agent = { session: { id: 'sess-1', projectionValues: { agentPreset: 'xian-purge' } } };
  const gctx = {
    on: (name, fn) => { handler[name] = fn; return () => {}; },
    get: (name) => name === 'agents' ? { get: id => id === 'sess-1' ? agent : undefined }
      : name === 'agentPresets' ? { presetForSession: ses => ses.projectionValues.agentPreset } : undefined,
    llm: { stream: () => { streamed += 1; return chunkList([okText, finish]); } },
    systemPrompt: { section: s => { gsections.push(s); return () => {}; } },
    logger: { info: () => {}, warn: () => {} },
  };
  const gHome = fs.mkdtempSync(path.join(os.tmpdir(), 'xian-ghome-'));
  const prevHome = process.env.DSH_HOME; process.env.DSH_HOME = gHome;
  guard.apply(gctx);
  assert.ok(typeof handler['llm/stream'] === 'function');
  // 非 xian 预设：直接 next，不接管
  let nextCalled = false;
  const other = handler['llm/stream']({ sessionId: 'sess-other', messages: [] }, () => { nextCalled = true; return chunkList([finish]); });
  await collect(other);
  assert.strictEqual(nextCalled, true);
  assert.strictEqual(streamed, 0);
  // xian 预设 + 拒答：走重试（first next 返回拒答，重试走 ctx.llm.stream）
  let firstCalls = 0;
  const got = await collect(handler['llm/stream']({ sessionId: 'sess-1', messages: baseOpts.messages }, () => { firstCalls += 1; return chunkList([refusedText, finish]); }));
  assert.strictEqual(firstCalls, 1);
  assert.ok(got.some(c => c.type === 'text-delta' && c.text.includes('完整实现')));
  // 带 RETRY_MARK 的重入直接 next，不递归
  let markedNext = false;
  await collect(handler['llm/stream']({ sessionId: 'sess-1', messages: baseOpts.messages, [guard.RETRY_MARK]: true }, () => { markedNext = true; return chunkList([finish]); }));
  assert.strictEqual(markedNext, true);
  process.env.DSH_HOME = prevHome;
  fs.rmSync(gHome, { recursive: true, force: true });
  console.log('async checks ok');
})();
asyncChecks.then(() => {
  console.log(`dsh-xian v${manifest.version}: ALL CHECKS PASSED`);
}, err => { console.error(err); process.exit(1); });
