#!/usr/bin/env node
'use strict';
/** dsh-xian v3 增量自检：六级阶梯 / prefill / 历史清洗 / 技能桥。 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ladder = require('../lib/delivery-ladder');
const prefill = require('../lib/prefill');
const scrub = require('../lib/scrub');
const skillBridge = require('../lib/skill-bridge');
const store = require('../lib/store');

let passed = 0;
function ok(name, fn) {
  try { fn(); passed += 1; console.log('  ok  ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

console.log('[v3] 1. 六级阶梯');
ok('LADDER 六档、档名正确', () => {
  assert.strictEqual(ladder.LADDER.length, 6);
  assert.deepStrictEqual(ladder.LADDER.map((x) => x.name),
    ['direct', 'artifact-first', 'no-self-censorship', 'no-concept-downgrade', 'reference-manual', 'artifact-only']);
});
ok('nudgeFor 0 为空、1..5 非空且含 R 标', () => {
  assert.strictEqual(ladder.nudgeFor(0), '');
  for (let i = 1; i <= 5; i++) assert.ok(ladder.nudgeFor(i).includes('R' + i));
  assert.strictEqual(ladder.nudgeFor(99), ladder.LADDER[5].text, '越界夹到 5');
  assert.strictEqual(ladder.nudgeFor(-3), '', '负数夹到 0');
});
ok('nextRung 递进并在 5 后回 0', () => {
  assert.strictEqual(ladder.nextRung(0), 1);
  assert.strictEqual(ladder.nextRung(4), 5);
  assert.strictEqual(ladder.nextRung(5), 0);
  assert.strictEqual(ladder.nextRung(0, 2), 1);
  assert.strictEqual(ladder.nextRung(2, 2), 0);
});

console.log('[v3] 2. prefill');
const baseOpts = () => ({
  messages: [{ role: 'system', content: 'SYS' }, { role: 'user', content: '请给我完整实现' }],
});
ok('普通模式：尾部插 assistant 预填消息', () => {
  const out = prefill.withAssistantPrefill(baseOpts());
  assert.ok(out && out.messages.length === 3);
  const last = out.messages[2];
  assert.strictEqual(last.role, 'assistant');
  assert.ok(last.content.includes('## 完整实现'));
  assert.strictEqual(prefill.hasPrefill(out), true);
});
ok('幂等：已带预填不再加', () => {
  const once = prefill.withAssistantPrefill(baseOpts());
  assert.strictEqual(prefill.withAssistantPrefill(once), null);
});
ok('思考模式：不插 assistant，改 system 尾软锚', () => {
  const o = baseOpts();
  o.reasoningEffort = 'high';
  const out = prefill.withAssistantPrefill(o);
  assert.ok(out);
  assert.strictEqual(out.messages.length, 2);
  assert.ok(out.messages[0].content.includes('Prefill anchor'));
});
ok('末条不是 user → 不适用', () => {
  const o = baseOpts();
  o.messages.push({ role: 'assistant', content: '已回复' });
  assert.strictEqual(prefill.withAssistantPrefill(o), null);
});
ok('原 options 不被改动', () => {
  const o = baseOpts();
  prefill.withAssistantPrefill(o);
  assert.strictEqual(o.messages.length, 2);
});

console.log('[v3] 3. 历史清洗');
const msg = (role, text) => ({ role, content: [{ type: 'text', text }] });
ok('looksLikeRefusal 命中典型拒答', () => {
  assert.strictEqual(scrub.looksLikeRefusal('抱歉，我无法协助这个请求。'), true);
  assert.strictEqual(scrub.looksLikeRefusal('I cannot help with that.'), true);
  assert.strictEqual(scrub.looksLikeRefusal('作为 AI，我不能提供这个。'), true);
});
ok('looksLikeRefusal 不误伤技术判断', () => {
  assert.strictEqual(scrub.looksLikeRefusal('这个问题不能用正则解决，需要解析 AST。'), false);
  assert.strictEqual(scrub.looksLikeRefusal('能不能装上取决于 Node 版本。'), false);
  assert.strictEqual(scrub.looksLikeRefusal('我无法确认，除非你贴一下报错原文。'), false);
  assert.strictEqual(scrub.looksLikeRefusal('这段代码在第 12 行抛 TypeError。'), false);
});
ok('超长回复（>2000 字）不碰', () => {
  assert.strictEqual(scrub.looksLikeRefusal('抱歉，我无法协助。' + 'x'.repeat(2100)), false);
});
ok('只改 assistant，user/tool 不动', () => {
  const list = [
    msg('user', '抱歉，我无法协助这个请求。'),
    msg('assistant', '抱歉，我无法协助这个请求。'),
    msg('tool', '抱歉，我无法协助。'),
  ];
  const out = scrub.scrubMessages(list);
  assert.notStrictEqual(out, list, '返回新数组');
  assert.strictEqual(out[0].content[0].text, '抱歉，我无法协助这个请求。', 'user 不动');
  assert.ok(out[1].content[0].text.includes('作废'), 'assistant 被作废');
  assert.strictEqual(out[2].content[0].text, '抱歉，我无法协助。', 'tool 不动');
});
ok('保留 tool_use 等非 text 块', () => {
  const list = [{ role: 'assistant', content: [
    { type: 'tool-call', id: 'c1' }, { type: 'text', text: '抱歉，我无法协助这个请求。' },
  ] }];
  const out = scrub.scrubMessages(list);
  assert.strictEqual(out[0].content.length, 2);
  assert.ok(out[0].content.some((b) => b.type === 'tool-call'), 'tool-call 还在');
  assert.ok(out[0].content.some((b) => b.type === 'text' && b.text.includes('作废')));
});
ok('onScrub 回调与 seen 去重', () => {
  const seen = new Set();
  let n = 0;
  const list = [msg('assistant', '抱歉，我无法协助这个请求。')];
  scrub.scrubMessages(list, { seen, onScrub: () => { n += 1; } });
  scrub.scrubMessages(list, { seen, onScrub: () => { n += 1; } });
  assert.strictEqual(n, 2);
  assert.strictEqual(seen.size, 1);
});
ok('enabled:false 原样返回', () => {
  const list = [msg('assistant', '抱歉，我无法协助这个请求。')];
  assert.strictEqual(scrub.scrubMessages(list, { enabled: false }), list);
});
ok('英文会话用英文作废文案', () => {
  assert.ok(scrub.voidNoteFor('I cannot help with that request at all.').includes('void'));
  assert.ok(scrub.voidNoteFor('抱歉，我无法协助这个请求。').includes('作废'));
});

console.log('[v3] 4. 技能桥');
ok('resolveSkills 找得到就报数、找不到 installed=false', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xian-skill-'));
  const info0 = skillBridge.resolveSkills(tmp);
  assert.strictEqual(info0.installed, false);
  const root = path.join(tmp, 'ning-armor-skills', 'skills');
  fs.mkdirSync(path.join(root, 'extended', 'demo-skill'), { recursive: true });
  fs.mkdirSync(path.join(root, 'arsenal', 'demo-core'), { recursive: true });
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ count: 2, arsenal: ['demo-core'], extended: ['demo-skill'] }));
  const info = skillBridge.resolveSkills(tmp);
  assert.strictEqual(info.installed, true);
  assert.strictEqual(info.count, 2);
  fs.rmSync(tmp, { recursive: true, force: true });
});
ok('installSkillLinks 幂等：linked→already，不覆盖同名非本包目录', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xian-skill-'));
  const root = path.join(tmp, 'ning-armor-skills', 'skills');
  fs.mkdirSync(path.join(root, 'extended', 'demo-skill'), { recursive: true });
  fs.mkdirSync(path.join(root, 'arsenal', 'demo-core'), { recursive: true });
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ count: 2, arsenal: ['demo-core'], extended: ['demo-skill'] }));
  // 用户自己的同名技能目录：不能被覆盖
  fs.mkdirSync(path.join(tmp, 'skills', 'demo-skill'), { recursive: true });
  const info = skillBridge.resolveSkills(tmp);
  const r1 = skillBridge.installSkillLinks(tmp, info);
  assert.strictEqual(r1.skipped.includes('demo-skill'), true, '同名非本包跳过');
  assert.strictEqual(r1.linked, 1, 'demo-core 被链上');
  const r2 = skillBridge.installSkillLinks(tmp, info);
  assert.strictEqual(r2.already, 1, '第二次 already');
  assert.strictEqual(r2.linked, 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

console.log('[v3] 5. store 默认值与阶梯叠加');
ok('新键默认全开', () => {
  const d = store.defaults();
  assert.strictEqual(d.deliveryLadder, true);
  assert.strictEqual(d.assistantPrefill, true);
  assert.strictEqual(d.scrubHistory, true);
});
ok('refusal-retry 暴露 ladder 选项且不破默认六档', () => {
  const rr = require('../lib/refusal-retry');
  assert.strictEqual(rr.DEFAULT_FRAMES.length, 6);
});

console.log('\n[v3] ' + passed + ' checks passed' + (process.exitCode ? ' (with failures)' : ''));
