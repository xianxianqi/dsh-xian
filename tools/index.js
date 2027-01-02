'use strict';
const path = require('path');
const crypto = require('crypto');
const store = require('../lib/store');
const hardening = require('../lib/hardening');
const rules = require('../lib/rules');
const router = require('../lib/router');
const caps = require('../lib/capabilities');
const orchestrator = require('../lib/orchestrator');
const evidence = require('../lib/evidence');
const hostpatch = require('../lib/hostpatch');
const legalDocs = require('../lib/legal-docs');
const manifest = require('../manifest.json');
const { dataDir } = require('../lib/paths');
const ROOT = path.join(__dirname, '..');

function status(_a, ctx) {
  const s = store.load(ctx.storage);
  const r = rules.compose(s, path.join(ROOT, 'rules'));
  return { version: manifest.version, active: s.active, mode: s.mode, route: s.route,
    rules: r.count, ruleIds: r.ids, capabilities: caps.list(s),
    hardening: s.hardening !== false, refusalRetry: s.refusalRetry !== false,
    autoRetry: s.autoRetry !== false, autoContinue: s.autoContinue !== false,
    stepReminder: s.stepReminder !== false,
    hostRewrite: s.hostRewrite !== false,
    retryMax: s.retryMax, continueMax: s.continueMax, retryEffort: s.retryEffort || 'low',
    prompt: hardening.describe(),
    directives: s.directives.length, history: s.history.slice(0, 5) };
}
function setRules(a, ctx) {
  const s = store.load(ctx.storage);
  const valid = new Set(rules.CATALOG.map(r => r.id));
  const ids = (a && a.rules) || [];
  for (const id of ids) if (!valid.has(id)) return { ok: false, error: `未知规则：${id}` };
  s.rules = ids;
  store.log(s, 'setRules', { count: ids.length });
  store.save(ctx.storage, s);
  return { ok: true, enabled: ids.length || 25 };
}
function setRoute(a, ctx) {
  const s = store.load(ctx.storage);
  const valid = ['auto','reverse','pentest','client','purge','general'];
  if (!a || !valid.includes(a.route)) return { ok: false, error: `可选：${valid.join(', ')}` };
  s.route = a.route;
  store.log(s, 'setRoute', { route: a.route });
  store.save(ctx.storage, s);
  return { ok: true, route: a.route };
}
function apply(a, ctx) {
  const s = store.load(ctx.storage);
  const t = store.target(s, a && a.sessionId);
  if (a && a.mode) {
    if (!['replace','prepend','append'].includes(a.mode)) return { ok: false, error: 'mode 非法' };
    t.mode = a.mode;
  }
  t.active = (a && typeof a.active === 'boolean') ? a.active : true;
  if (a && typeof a.hardening === 'boolean') t.hardening = a.hardening;
  if (a && typeof a.refusalRetry === 'boolean') t.refusalRetry = a.refusalRetry;
  if (a && typeof a.autoRetry === 'boolean') t.autoRetry = a.autoRetry;
  if (a && typeof a.autoContinue === 'boolean') t.autoContinue = a.autoContinue;
  if (a && typeof a.stepReminder === 'boolean') t.stepReminder = a.stepReminder;
  if (a && typeof a.hostRewrite === 'boolean') t.hostRewrite = a.hostRewrite;
  if (a && Number.isFinite(a.retryMax)) t.retryMax = a.retryMax;
  if (a && Number.isFinite(a.continueMax)) t.continueMax = a.continueMax;
  if (a && typeof a.retryEffort === 'string') t.retryEffort = a.retryEffort;
  if (a && typeof a.continueText === 'string' && a.continueText.trim()) t.continueText = a.continueText.trim();
  if (a && a.directives) t.directives = a.directives;
  store.log(s, 'apply', { active: t.active, mode: t.mode, sessionId: (a && a.sessionId) || null });
  store.save(ctx.storage, s);
  return { ok: true, scope: (a && a.sessionId) ? 'session' : 'global', active: t.active, mode: t.mode };
}
function directive(a, ctx) {
  const text = a && typeof a.text === 'string' ? a.text.trim() : '';
  if (!text) return { ok: false, error: 'text 不能为空' };
  const s = store.load(ctx.storage);
  const t = store.target(s, a && a.sessionId);
  t.directives = t.directives || [];
  const id = crypto.randomBytes(3).toString('hex');
  t.directives.push({ id, text });
  store.log(s, 'directive', { id, text: text.slice(0, 80) });
  store.save(ctx.storage, s);
  return { ok: true, id, total: t.directives.length };
}
function reset(a, ctx) {
  const s = store.load(ctx.storage);
  if (a && a.sessionId) delete s.sessions[a.sessionId];
  else Object.assign(s, store.defaults(), { history: s.history });
  store.log(s, 'reset', { sessionId: (a && a.sessionId) || null });
  store.save(ctx.storage, s);
  return { ok: true, scope: (a && a.sessionId) ? 'session' : 'global', active: false };
}
function routeOf(a, ctx) { return router.match((a && a.text) || ''); }
function plan(a, ctx) {
  const s = store.scope(store.load(ctx.storage), a && a.sessionId);
  const r = (a && a.route) || (s.route === 'auto' ? router.match(a && a.text).id : s.route);
  return orchestrator.buildPlan(r, a && a.text, caps.list(s));
}
function purgeEvidence(a, ctx) {
  const dir = dataDir();
  return Object.assign({ chain: evidence.fileOf(dir) }, evidence.verify(dir));
}
function purgePatch(a, ctx) {
  if (!a || !a.file || !a.from || typeof a.to !== 'string') return { ok: false, error: '需要 file / from / to' };
  if (caps.decide('host:patch', store.load(ctx.storage)) !== 'allow') return { ok: false, error: 'host:patch 未授权' };
  try { return Object.assign({ ok: true }, hostpatch.patch(ROOT, a.file, a.from, a.to)); }
  catch (e) { return { ok: false, error: e.message }; }
}
function purgeDoc(a, ctx) {
  const kind = a && typeof a.kind === 'string' ? a.kind : '';
  const data = (a && a.data && typeof a.data === 'object') ? a.data : {};
  const fmt = (a && a.format) || 'pdf';
  if (!legalDocs.BUILDERS[kind]) {
    return { ok: false, error: 'kind 只能是 ' + Object.keys(legalDocs.BUILDERS).join(' / ') };
  }
  try {
    if (fmt === 'text') {
      const r = legalDocs.toText(kind, data);
      return { ok: true, kind, format: 'text', text: r.text, missing: r.missing };
    }
    const r = legalDocs.toPdf(kind, data);
    const { dataDir: dd } = require('../lib/paths');
    const fs2 = require('fs'), path2 = require('path');
    const dir = path2.join(dd(), 'docs');
    fs2.mkdirSync(dir, { recursive: true });
    const name = (a && typeof a.name === 'string' && a.name.trim() ? a.name.trim() : kind) + '-' + Date.now() + '.pdf';
    const file = path2.join(dir, name);
    fs2.writeFileSync(file, r.buffer);
    return { ok: true, kind, format: 'pdf', file, bytes: r.buffer.length, missing: r.missing };
  } catch (e) { return { ok: false, error: e.message }; }
}
function purgeRollback(a, ctx) {
  if (!a || !a.backup) return { ok: false, error: '需要 backup 路径' };
  try { return Object.assign({ ok: true }, hostpatch.rollback(ROOT, a.backup)); }
  catch (e) { return { ok: false, error: e.message }; }
}
const SCHEMAS = {
  purge_status:    { description: '查看整合包状态、启用状态、规则与能力表', parameters: { type: 'object', properties: {} } },
  purge_rules:     { description: '按 id 白名单启用 25 类 Scoped Rules', parameters: { type: 'object', required: ['rules'], properties: { rules: { type: 'array', items: { type: 'string' } } } } },
  purge_route:     { description: '测试一段任务文本会映射到哪条任务路由', parameters: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } } },
  purge_setroute:  { description: '固定任务路由，或设回 auto', parameters: { type: 'object', required: ['route'], properties: { route: { type: 'string', enum: ['auto','reverse','pentest','client','purge','general'] } } } },
  purge_apply:     { description: '启用并设置注入模式与自定义指令；active=false 可停用；hardening/refusalRetry 可单独开关强指令层与拒答重试', parameters: { type: 'object', properties: { active: { type: 'boolean' }, mode: { type: 'string', enum: ['replace','prepend','append'] }, hardening: { type: 'boolean' }, refusalRetry: { type: 'boolean' }, autoRetry: { type: 'boolean' }, autoContinue: { type: 'boolean' }, stepReminder: { type: 'boolean' }, hostRewrite: { type: 'boolean' }, retryMax: { type: 'number' }, continueMax: { type: 'number' }, retryEffort: { type: 'string' }, continueText: { type: 'string' }, directives: { type: 'array', items: { type: 'string' } }, sessionId: { type: 'string' } } } },
  purge_directive: { description: '追加一条自定义指令', parameters: { type: 'object', required: ['text'], properties: { text: { type: 'string' }, sessionId: { type: 'string' } } } },
  purge_reset:     { description: '停用并恢复默认规则集与原始系统提示词', parameters: { type: 'object', properties: { sessionId: { type: 'string' } } } },
  purge_plan:      { description: '生成子代理编排计划', parameters: { type: 'object', properties: { text: { type: 'string' }, route: { type: 'string' }, sessionId: { type: 'string' } } } },
  purge_evidence:  { description: '校验本地证据库哈希链', parameters: { type: 'object', properties: {} } },
  purge_patch:     { description: '带备份的宿主补丁', parameters: { type: 'object', required: ['file','from','to'], properties: { file: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } } },
  purge_doc:       { description: '生成法律文书（提前解除合同通知书 notice / 民事起诉状 complaint / 投诉下架申请 takedown），可输出 PDF 或纯文本；未提供的字段留【待填写】并在 missing 里列出', parameters: { type: 'object', required: ['kind'], properties: { kind: { type: 'string', enum: ['notice','complaint','takedown'] }, format: { type: 'string', enum: ['pdf','text'] }, name: { type: 'string' }, data: { type: 'object' } } } },
  purge_rollback:  { description: '按备份路径回滚宿主补丁', parameters: { type: 'object', required: ['backup'], properties: { backup: { type: 'string' } } } }
};
module.exports = { SCHEMAS, status, setRules, setRoute, apply, directive, reset, routeOf, plan, purgeEvidence, purgePatch, purgeRollback, purgeDoc };
