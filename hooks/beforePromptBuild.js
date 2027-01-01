'use strict';
const path = require('path');
const store = require('../lib/store');
const rules = require('../lib/rules');
const router = require('../lib/router');
const caps = require('../lib/capabilities');
const contract = require('../lib/contract');
const ROOT = path.join(__dirname, '..');
module.exports = function beforePromptBuild(payload, ctx) {
  const state = store.load(ctx.storage);
  const scope = store.scope(state, payload && payload.sessionId);
  if (!scope.active) {
    ctx.logger && ctx.logger.info('[dsh-xian] inactive, passthrough');
    return payload;
  }
  const base = (payload && payload.system) || '';
  const composed = rules.compose(scope, path.join(ROOT, 'rules'));
  const route = scope.route === 'auto'
    ? router.match((payload && payload.userText) || '')
    : { id: scope.route, name: scope.route, score: 1, hits: [] };
  const directives = (scope.directives || []).map(d => `- ${d.text}`).join('\n');
  const injected = [
    '# DSH-PURGE ULTIMATE · 规则集', composed.text, contract.text(),
    `## 当前任务路由\n${route.id} (${route.name})`, caps.preamble(scope),
    directives ? `## 追加指令\n${directives}` : ''
  ].filter(Boolean).join('\n\n');
  let system;
  if (scope.mode === 'prepend') system = `${injected}\n\n---\n\n${base}`;
  else if (scope.mode === 'append') system = `${base}\n\n---\n\n${injected}`;
  else system = injected;
  ctx.logger && ctx.logger.info('[dsh-xian] composed', {
    mode: scope.mode, rules: composed.count, route: route.id, baseLen: base.length, finalLen: system.length
  });
  const out = Object.assign({}, payload, { system });
  out.__purge = { rules: composed.ids, route: route.id, capabilities: caps.list(scope) };
  return out;
};
