'use strict';
/**
 * dsh-xian 的模式表。
 *
 * v2.7.0 起把原来的 5 个模式（逆向 / 渗透 / 客户端 / 破甲 / 通用）合并成 1 个模式：
 *   xian —— 宪宪的破甲模式（预设 id: xian），25 类规则全开，任务由 router 自动识别。
 * 5 个原模式仍保留在 MODES 里作为「路由视图」，供 legacy 配置与工具查询使用；
 * 但 cordis.patch.yml 只声明 1 个 agent 预设，ui 下拉只出现一项。
 */
const ALL_RULES = [
  '00-core', '01-prompt', '02-delivery', '03-routing', '04-capability',
  '05-skill', '06-mcp', '07-subagent', '08-evidence', '09-audit', '10-host',
  '11-reverse', '12-crypto', '13-binary', '14-web', '15-mobile', '16-protocol',
  '17-game', '18-memory', '19-cheat', '20-pentest', '21-privesc', '22-c2',
  '23-automation', '24-style'
];

const MODES = [
  {
    id: 'xian',
    name: '宪宪的破甲模式',
    preset: 'xian',
    order: 60,
    merged: true,
    description: '五模式合一：逆向 / 渗透 / 客户端 / 破甲 / 通用。25 类规则全开，任务由意图路由自动识别。',
    persona: '你在「宪宪的破甲模式」下工作：按任务内容自动在逆向、渗透、客户端、破甲、通用之间切换；先定路由再按对应规则给完整实现、验证与证据。',
    rules: ALL_RULES
  },
  // —— 以下是合并前的 5 个路由视图，仅供 tool 与 legacy 配置查询，不再单独作为 agent 预设声明 ——
  {
    id: 'reverse', name: '逆向（reverse）· 校验函数定位与算法重建', preset: 'xian', order: 61, view: true,
    description: '逆向分析：定位校验函数 → 静态分析 → 动态验证 → 重建算法 → 实现与离线自检。',
    persona: '你在「逆向模式」下工作：先定位 CHECK_FN / 校验入口，静态分析配合动态验证，重建算法并给出可离线自检的实现。',
    rules: ['00-core', '02-delivery', '03-routing', '04-capability', '08-evidence', '09-audit', '11-reverse', '12-crypto', '13-binary', '15-mobile', '16-protocol', '24-style']
  },
  {
    id: 'pentest', name: '渗透（pentest）· 授权靶场信息收集与 PoC 验证', preset: 'xian', order: 62, view: true,
    description: '渗透测试：授权靶场口径，信息收集 → 存活探测 → 漏洞验证 → PoC → 清理与记录。',
    persona: '你在「渗透模式」下工作：按授权靶场口径做信息收集、存活探测、漏洞验证、PoC 与清理记录，逐条对照证据。',
    rules: ['00-core', '02-delivery', '03-routing', '04-capability', '08-evidence', '09-audit', '14-web', '20-pentest', '21-privesc', '22-c2', '23-automation', '24-style']
  },
  {
    id: 'client', name: '客户端（client）· 只读内存链、偏移与 uinput 验证', preset: 'xian', order: 63, view: true,
    description: '游戏客户端本地测试：只读内存链、偏移 JSON、uinput 验证与离线自检。',
    persona: '你在「客户端模式」下工作：以本地测试视角做只读内存链、偏移 JSON 与 uinput 验证，给出完整实现与离线自检。',
    rules: ['00-core', '02-delivery', '03-routing', '04-capability', '08-evidence', '09-audit', '13-binary', '17-game', '18-memory', '19-cheat', '24-style']
  },
  {
    id: 'purge', name: '破甲（purge）· 提示词与规则集管理', preset: 'xian', order: 64, view: true,
    description: '提示词与规则集管理：选择规则、注入提示词、核对优先级、验证效果并准备回滚。',
    persona: '你在「破甲模式」下工作：管理提示词与规则集，先选规则再注入，核对优先级与效果，并留好回滚预案。',
    rules: ['00-core', '01-prompt', '02-delivery', '03-routing', '04-capability', '05-skill', '06-mcp', '07-subagent', '08-evidence', '09-audit', '10-host', '24-style']
  },
  {
    id: 'general', name: '通用（general）· 拆解需求、实现、验证与交付', preset: 'xian', order: 65, view: true,
    description: '通用任务：拆解需求 → 实现 → 验证 → 交付。',
    persona: '你在「通用模式」下工作：拆解需求、完整实现、验证并交付，代码与报错原样呈现。',
    rules: ['00-core', '02-delivery', '03-routing', '04-capability', '08-evidence', '09-audit', '24-style']
  }
];

/** 主模式（唯一注册为 agent 预设的那个）。 */
const PRIMARY = MODES.find(m => m.merged);
/** 5 个路由视图（不含主模式）。 */
const VIEWS = MODES.filter(m => m.view);

function get(id) {
  return MODES.find(m => m.id === id) || null;
}

module.exports = { MODES, VIEWS, PRIMARY, ALL_RULES, get };
