'use strict';
/**
 * dsh-xian/guard —— 全局 llm/stream 守护（挂在 bundle patch 的顶层行 dsh-xian-guard）。
 *
 * 只对正在使用 5 个 xian-* 预设的会话生效，且 hardening / refusalRetry 未被关闭时：
 *   - 给 llm/stream 套一层拒答检测 + 有限重试（lib/refusal-retry.js）；
 *   - 重试走 ctx.llm.stream() 新开一条请求（Cordis 的 next 只能调一次）。
 * 其它预设、辅助请求（purpose）、回退请求、服务缺失、内部异常：全部原样放行。
 */
const store = require('./lib/store');
const { MODES } = require('./lib/modes');
const { createFileStorage } = require('./lib/file-storage');
const { streamWithRefusalRetry } = require('./lib/refusal-retry');
const evidence = require('./lib/evidence');
const { dataDir } = require('./lib/paths');

const RETRY_MARK = Symbol.for('dsh-xian.retry');
const XIAN_PRESETS = new Set(MODES.map(m => m.preset));

function presetOf(ctx, sessionId) {
  if (!sessionId) return '';
  let agent = null;
  try {
    const agents = typeof ctx.get === 'function' ? ctx.get('agents') : null;
    agent = agents && typeof agents.get === 'function' ? agents.get(sessionId) : null;
  } catch (_) { agent = null; }
  if (!agent || !agent.session) return '';
  try {
    const presets = typeof ctx.get === 'function' ? ctx.get('agentPresets') : null;
    if (presets && typeof presets.presetForSession === 'function') {
      const id = presets.presetForSession(agent.session);
      if (id) return String(id);
    }
  } catch (_) { /* 回落读会话自身记录 */ }
  try {
    const s = agent.session;
    const projected = s.projectionValues && s.projectionValues.agentPreset;
    if (typeof projected === 'string' && projected) return projected;
    if (typeof s.agentPreset === 'string' && s.agentPreset) return s.agentPreset;
    if (s.header && typeof s.header.agentPreset === 'string' && s.header.agentPreset) return s.header.agentPreset;
    const events = typeof s.events === 'function' ? s.events() : (Array.isArray(s.events) ? s.events : []);
    let found = '';
    for (const event of events || []) {
      if (event && event.type === 'agent-preset/selected') {
        const name = event.data && (event.data.agentPreset || event.data.preset);
        if (typeof name === 'string' && name) found = name;
      }
    }
    return found;
  } catch (_) { return ''; }
}

function audit(event, data) {
  try {
    evidence.append(dataDir(), Object.assign({ tool: 'llm_retry', event }, data));
  } catch (_) { /* 证据链写入失败不影响对话 */ }
}

module.exports = {
  name: 'dsh-xian-guard',
  inject: ['llm', 'agents'],
  RETRY_MARK,
  XIAN_PRESETS,
  presetOf,
  apply(ctx) {
    const storage = createFileStorage(__dirname);
    ctx.on('llm/stream', (options, next) => {
      if (options && options[RETRY_MARK]) return next();
      if (options && typeof options.purpose === 'string' && options.purpose.trim()) return next();
      const preset = presetOf(ctx, options && options.sessionId);
      if (!XIAN_PRESETS.has(preset)) return next();
      let state;
      try { state = store.load(storage); } catch (_) { return next(); }
      if (state.hardening === false || state.refusalRetry === false) return next();
      const first = next();
      const retryStream = (opts) => {
        const marked = Object.assign({}, opts, { [RETRY_MARK]: true });
        const llm = ctx.llm || (typeof ctx.get === 'function' ? ctx.get('llm') : null);
        return llm.stream(marked);
      };
      return streamWithRefusalRetry(() => first, options, {
        retryStream,
        audit,
        bufferChars: 400,
      });
    });
  }
};
