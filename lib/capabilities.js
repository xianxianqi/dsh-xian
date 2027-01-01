'use strict';
const CAPABILITIES = [
  'prompt:read','prompt:write','storage:read','storage:write',
  'fs:read','fs:write','shell:exec','net:fetch','mcp:call',
  'skill:run','subagent:spawn','host:patch','evidence:append'
];
function list(scope) {
  const c = scope.capabilities || {};
  const deny = new Set(c.deny || []);
  const allow = c.allow && c.allow.length ? new Set(c.allow) : null;
  return CAPABILITIES.filter(k => !deny.has(k) && (!allow || allow.has(k)));
}
function decide(cap, scope) {
  const c = scope.capabilities || {};
  if ((c.deny || []).includes(cap)) return 'deny';
  if (c.allow && c.allow.length && !c.allow.includes(cap)) return 'deny';
  return 'allow';
}
function preamble(scope) {
  return `## 能力协议\n允许：${list(scope).join(', ') || '（无）'}\n调用 Skill/MCP 前先按此表核对；被拒的能力不得绕过。`;
}
module.exports = { CAPABILITIES, list, decide, preamble };
