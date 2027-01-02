'use strict';
const tools = require('../tools/index');

const TOOL_NAMES = [
  'purge_status', 'purge_rules', 'purge_route', 'purge_setroute', 'purge_apply',
  'purge_directive', 'purge_reset', 'purge_plan', 'purge_evidence', 'purge_patch',
  'purge_rollback', 'purge_doc'
];

const HANDLERS = {
  purge_status: tools.status, purge_rules: tools.setRules, purge_route: tools.routeOf,
  purge_setroute: tools.setRoute, purge_apply: tools.apply, purge_directive: tools.directive,
  purge_reset: tools.reset, purge_plan: tools.plan, purge_evidence: tools.purgeEvidence,
  purge_patch: tools.purgePatch, purge_rollback: tools.purgeRollback, purge_doc: tools.purgeDoc
};

/** 生成一个 DSH tools.register 需要的 definition。callCtx 可带 presetRoute。 */
function toolDefinition(name, callCtx) {
  const schema = tools.SCHEMAS[name];
  const fn = HANDLERS[name];
  return {
    name,
    description: schema.description,
    parameters: schema.parameters,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]
    },
    async execute(args) {
      return fn(args && typeof args === 'object' ? args : {}, callCtx);
    }
  };
}

/** 注册全部 12 个工具到给定 ctx.tools（scoped 或全局）。 */
function registerTools(ctx, callCtx) {
  for (const name of TOOL_NAMES) ctx.tools.register(toolDefinition(name, callCtx));
}

module.exports = { TOOL_NAMES, toolDefinition, registerTools };
