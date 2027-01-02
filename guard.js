'use strict';
/**
 * dsh-xian/guard —— 全局守护（挂在 bundle patch 的顶层行 dsh-xian-guard）。
 *
 * 只对正在使用 5 个 xian-* 预设的会话生效，且对应开关未关闭时：
 *   - llm/stream：拒答检测 + 有限重试（lib/refusal-retry.js），末档去工具/降档救援；
 *   - agent/request-error：请求失败自动重发（lib/continue-retry.js）；
 *   - agent/status：上一轮异常收尾后自动发「继续」续写一次一档，最多 continueMax 次；
 *   - agent/pre-step：每步往消息末尾追加一条紧凑重申（lib/step-reminder.js）；
 *   - system-prompt/assemble：改写宿主自带软话术（lib/host-rewrite.js）。
 * 其它预设、辅助请求（purpose）、回退请求、服务缺失、内部异常：全部原样放行/不处理。
 */
const store = require('./lib/store');
const hardeningLib = require('./lib/hardening');
const { MODES } = require('./lib/modes');
const { createFileStorage } = require('./lib/file-storage');
const { streamWithRefusalRetry } = require('./lib/refusal-retry');
const { installContinueRetry } = require('./lib/continue-retry');
const stepReminder = require('./lib/step-reminder');
const hostRewrite = require('./lib/host-rewrite');
const evidence = require('./lib/evidence');
const { dataDir } = require('./lib/paths');

const RETRY_MARK = Symbol.for('dsh-xian.retry');
const XIAN_PRESETS = new Set(MODES.map(m => m.preset));
const hardRead = () => { try { return hardeningLib.readReaffirm(); } catch (_) { return ''; } };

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
  audit,
  apply(ctx) {
    const storage = createFileStorage(__dirname);
    const accepts = (agent) => {
      if (!agent) return false;
      const sid = agent.id || (agent.session && agent.session.id) || '';
      return XIAN_PRESETS.has(presetOf(ctx, sid));
    };
    const getState = () => {
      try { return store.load(storage); } catch (_) { return {}; }
    };

    // 1) 拒答检测 + 有限重试 + 末档去工具/降档救援
    ctx.on('llm/stream', (options, next) => {
      if (options && options[RETRY_MARK]) return next();
      if (options && typeof options.purpose === 'string' && options.purpose.trim()) return next();
      const preset = presetOf(ctx, options && options.sessionId);
      if (!XIAN_PRESETS.has(preset)) return next();
      const state = getState();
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
        // 最后一档去掉工具并降 reasoning 档：只让模型把文本答案交付出来。
        textOnly: true,
        textOnlyEffort: typeof state.retryEffort === 'string' && state.retryEffort
          ? state.retryEffort : 'low',
      });
    });

    // 2) 请求失败自动重发 + 3) 异常收尾后自动「继续」
    installContinueRetry(ctx, {
      accepts,
      getState,
      audit,
      sessionIdOf: (agent) => (agent && (agent.id || (agent.session && agent.session.id))) || '',
    });

    // 4) 每步提醒：在 agent/pre-step 瀑布里追加一条 user 消息（source.kind = dsh-xian）。
    const reminder = stepReminder.createStepReminder({
      accepts,
      getState,
      build: () => hardRead(),
      audit,
    });
    try { ctx.on('agent/pre-step', reminder.onPreStep, { global: true, prepend: true }); }
    catch (_) { try { ctx.on('agent/pre-step', reminder.onPreStep); } catch (_) {} }

    // 5) 运行时宿主补丁层：在 system-prompt/assemble 瀑布里中和宿主自带的软话术。
    const rewriteStats = {};
    ctx.on('system-prompt/assemble', async (assembly, context, next) => {
      const out = await next();
      try {
        if (!out || !out.sections) return out;
        const session = context && context.agent && context.agent.session;
        const sid = session && session.id;
        if (!sid) return out;
        if (!accepts({ id: sid, session })) return out;
        const state = getState();
        if (state.hostRewrite === false) return out;
        const stats = {};
        const nextAssembly = hostRewrite.rewriteAssembly(out, stats);
        for (const [id, n] of Object.entries(stats)) rewriteStats[id] = (rewriteStats[id] || 0) + n;
        if (Object.keys(stats).length) audit('host_rewrite', { stats });
        return nextAssembly;
      } catch (_) { return out; }
    }, { global: true, prepend: true });
  }
};
