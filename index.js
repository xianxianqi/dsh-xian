'use strict';
const path = require('path');
const beforePromptBuild = require('./hooks/beforePromptBuild');
const afterToolCall = require('./hooks/afterToolCall');
const tools = require('./tools/index');
const manifest = require('./manifest.json');
const { createFileStorage } = require('./lib/file-storage');

const ROOT = path.join(__dirname);
const TOOL_NAMES = [
  'purge_status', 'purge_rules', 'purge_route', 'purge_setroute', 'purge_apply',
  'purge_directive', 'purge_reset', 'purge_plan', 'purge_evidence', 'purge_patch',
  'purge_rollback'
];

/** 生成一个 DSH tools.register 需要的 definition。 */
function toolDefinition(name, ctx) {
  const schema = tools.SCHEMAS[name];
  const fn = {
    purge_status: tools.status, purge_rules: tools.setRules, purge_route: tools.routeOf,
    purge_setroute: tools.setRoute, purge_apply: tools.apply, purge_directive: tools.directive,
    purge_reset: tools.reset, purge_plan: tools.plan, purge_evidence: tools.purgeEvidence,
    purge_patch: tools.purgePatch, purge_rollback: tools.purgeRollback
  }[name];
  return {
    name,
    description: schema.description,
    parameters: schema.parameters,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]
    },
    async execute(args) {
      return fn(args && typeof args === 'object' ? args : {}, ctx);
    }
  };
}

module.exports = {
  name: 'dsh-xian',
  inject: ['systemPrompt', 'tools'],
  apply(ctx) {
    const storage = createFileStorage(ROOT);
    const callCtx = {
      storage,
      logger: {
        info: (...args) => ctx.logger && ctx.logger.info && ctx.logger.info(...args),
        warn: (...args) => ctx.logger && ctx.logger.warn && ctx.logger.warn(...args),
      }
    };

    // 1) 规则注入：默认停用，原样放行；启用后按 systemPrompt.section 注入。
    const sectionName = 'dsh-xian:rules';
    ctx.systemPrompt.section({
      name: sectionName,
      order: 900,
      text: () => beforePromptBuild({ system: '', userText: '' }, callCtx).system || ''
    });
    ctx.logger && ctx.logger.info && ctx.logger.info(`[dsh-xian] v${manifest.version} ready (inactive by default)`);

    // 2) 工具
    for (const name of TOOL_NAMES) {
      ctx.tools.register(toolDefinition(name, callCtx));
    }

    // 3) 工具结果写入证据链；DSH 的真实签名是 (exec, result)
    ctx.on('tools/result', (exec, result) => {
      try {
        afterToolCall({
          sessionId: exec && exec.agent && exec.agent.session && exec.agent.session.id,
          name: exec && exec.name,
          error: result && result.isError ? (result.error && result.error.message || 'error') : null,
          result: result && result.value !== undefined ? JSON.stringify(result.value) : ''
        }, callCtx);
      } catch (error) {
        ctx.logger && ctx.logger.warn && ctx.logger.warn('[dsh-xian] evidence append failed: ' + (error && error.message || error));
      }
    });
  }
};
