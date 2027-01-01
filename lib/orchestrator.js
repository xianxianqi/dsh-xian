'use strict';
const PHASES = {
  reverse: ['定位 CHECK_FN','静态分析与反编译','动态验证','重建算法','实现与离线自检'],
  pentest: ['信息收集','存活与指纹','漏洞探测','PoC 验证','清理与记录'],
  client:  ['目标与偏移','读取链','调用与注入','uinput 验证','离线自检'],
  purge:   ['规则集选择','提示词注入','优先级核对','效果验证','回滚预案'],
  general: ['拆解需求','实现','验证','交付']
};
function buildPlan(routeId, task, caps) {
  const phases = PHASES[routeId] || PHASES.general;
  return {
    route: routeId, task: String(task || '').slice(0, 300), capabilities: caps,
    phases: phases.map((name, i) => ({ index: i + 1, name,
      resultSchema: { status: 'ok|blocked|skipped', artifacts: ['string'], evidence: ['ev_id'] } }))
  };
}
module.exports = { PHASES, buildPlan };
