'use strict';
/**
 * dsh-xian/preset —— 在某个 agent 预设的 scope 里注册该模式的规则段与工具。
 * 由 cordis.patch.yml 的 5 个 preset-xian-* 声明各挂一行，config.route 为模式 id。
 * 预设被选中即视为启用：不读 active 开关，规则固定为该模式的规则白名单。
 */
const path = require('path');
const store = require('./lib/store');
const rules = require('./lib/rules');
const caps = require('./lib/capabilities');
const contract = require('./lib/contract');
const { MODES, get: getMode } = require('./lib/modes');
const hardening = require('./lib/hardening');
const { createFileStorage } = require('./lib/file-storage');
const { TOOL_NAMES, toolDefinition } = require('./lib/tool-defs');
const tools = require('./tools/index');
const manifest = require('./manifest.json');

const ROOT = path.join(__dirname);
const RULES_DIR = path.join(ROOT, 'rules');

function buildRulesText(mode, state) {
  const composed = rules.compose({ rules: mode.rules, disabledRules: [] }, RULES_DIR);
  const directives = (state.directives || []).map(d => `- ${d.text}`).join('\n');
  return [
    `# dsh-xian · ${mode.name}`,
    composed.text,
    contract.text(),
    `## 当前任务路由\n${mode.id} (${mode.name})`,
    caps.preamble(state),
    directives ? `## 追加指令\n${directives}` : ''
  ].filter(Boolean).join('\n\n');
}

/** 预设内对工具做适配：路由固定为预设模式，启用状态由“选中预设”决定。 */
function adaptHandler(name, mode, callCtx) {
  const base = {
    purge_status: tools.status, purge_rules: tools.setRules, purge_route: tools.routeOf,
    purge_setroute: tools.setRoute, purge_apply: tools.apply, purge_directive: tools.directive,
    purge_reset: tools.reset, purge_plan: tools.plan, purge_evidence: tools.purgeEvidence,
    purge_patch: tools.purgePatch, purge_rollback: tools.purgeRollback
  }[name];
  return (args) => {
    const a = args && typeof args === 'object' ? args : {};
    if (name === 'purge_status') {
      return Object.assign(base(a, callCtx), { route: mode.id, preset: mode.preset, rules: mode.rules.length });
    }
    if (name === 'purge_route') {
      const r = base(a, callCtx);
      return Object.assign({}, r, { presetRoute: mode.id });
    }
    if (name === 'purge_plan') {
      return base(Object.assign({}, a, { route: mode.id }), callCtx);
    }
    if (name === 'purge_setroute') {
      return { ok: false, error: `当前为预设 ${mode.preset}，路由固定为 ${mode.id}；切换模式请换用其他 agent 预设。` };
    }
    if (name === 'purge_apply') {
      return base(Object.assign({}, a, { active: true, mode: a.mode || 'replace' }), callCtx);
    }
    return base(a, callCtx);
  };
}

function presetToolDefinition(name, mode, callCtx) {
  const def = toolDefinition(name, callCtx);
  const adapted = adaptHandler(name, mode, callCtx);
  return Object.assign({}, def, {
    async execute(args) { return adapted(args); }
  });
}

module.exports = {
  name: 'dsh-xian-preset',
  inject: ['systemPrompt', 'tools'],
  apply(ctx, config) {
    const route = config && config.route;
    const mode = getMode(route);
    if (!mode) throw new Error(`dsh-xian/preset: 未知模式 ${JSON.stringify(route)}；可选：${MODES.map(m => m.id).join(', ')}`);
    const storage = createFileStorage(ROOT);
    const callCtx = {
      storage,
      presetRoute: mode.id,
      logger: {
        info: (...args) => ctx.logger && ctx.logger.info && ctx.logger.info(...args),
        warn: (...args) => ctx.logger && ctx.logger.warn && ctx.logger.warn(...args),
      }
    };

    ctx.systemPrompt.section({
      name: `dsh-xian:${mode.id}:rules`,
      order: 900,
      text: () => buildRulesText(mode, store.load(storage))
    });

    // 强指令层（原理同 dsh-purge-community 的头尾双段注入）：
    // 头 -100000（稳定前缀）、尾 10150（贴近输出，长上下文中衰减最小）。
    // interpolate:false，避免正文里的 {{...}} 触发宿主变量解析报错；空文件=关闭。
    const guardText = () => (store.load(storage).hardening === false ? '' : hardening.readOperatorPrompt());
    ctx.systemPrompt.section({
      name: `dsh-xian:${mode.id}:guard-head`,
      order: -100000,
      interpolate: false,
      text: guardText
    });
    ctx.systemPrompt.section({
      name: `dsh-xian:${mode.id}:guard-tail`,
      order: 10150,
      interpolate: false,
      text: guardText
    });

    for (const name of TOOL_NAMES) ctx.tools.register(presetToolDefinition(name, mode, callCtx));

    ctx.on('tools/result', (exec, result) => {
      try {
        require('./hooks/afterToolCall')({
          sessionId: exec && exec.agent && exec.agent.session && exec.agent.session.id,
          name: exec && exec.name,
          error: result && result.isError ? (result.error && result.error.message || 'error') : null,
          result: result && result.value !== undefined ? JSON.stringify(result.value) : ''
        }, callCtx);
      } catch (error) {
        ctx.logger && ctx.logger.warn && ctx.logger.warn('[dsh-xian] evidence append failed: ' + (error && error.message || error));
      }
    });
    ctx.logger && ctx.logger.info && ctx.logger.info(`[dsh-xian/preset] ${mode.preset} v${manifest.version} ready (${mode.rules.length} rules)`);
  }
};
