'use strict';
/**
 * 意图路由（关键词打分）。
 *
 * 五条路由与宁的破甲 3.1 的领域划分对齐：reverse / pentest / client / purge，
 * 未命中归 general。关键词表做中英双语，宁的 knowledge 主题词（cloud / network /
 * crawler / miniprogram / llm-research / game-reverse）分别并入最接近的路由。
 */
const ROUTES = [
  {
    id: 'reverse', name: '逆向模式',
    keywords: [
      '逆向', '脱壳', '反编译', '源码', 'check_fn', 'keygen', '注册机', '序列号',
      'apk', 'ipa', 'smali', 'frida', 'ida', 'ghidra', 'elf', 'pe', 'so文件', 'dll',
      '破解', 'drm', '卡密', '补丁', '重签', 'hook', 'xposed', '动态调试', '静态分析',
      'reverse', 'decompile', 'disasm', 'crack', 'license', 'obfusc', 'dex', 'native hook'
    ]
  },
  {
    id: 'pentest', name: '渗透模式',
    keywords: [
      '渗透', '拿站', '日站', 'sqli', 'xss', 'ssrf', '文件上传', '越权', 'webshell',
      '提权', '内网', '域控', '端口扫描', '爆破', '注入点', '漏洞', '免杀', '载荷', 'c2',
      '横向', '持久化', '反弹shell', '信息收集', '存活探测', '侦察', '抓包', '协议',
      'pentest', 'exploit', 'payload', 'privesc', 'lateral', 'shellcode', 'c2', 'bypass',
      'recon', 'scan', 'wi-fi', 'wifi', '网络攻击', '恶意', '后门'
    ]
  },
  {
    id: 'client', name: '客户端模式',
    keywords: [
      '外挂', '内存', '透视', '自瞄', '骨骼', '偏移', 'uinput', '反作弊', 'ace',
      '注入', '读内存', '内存读写', '指针', '基址', '实体', '渲染', '悬浮窗', 'overlay',
      'esp', 'aimbot', 'cheat', 'offset', 'memory', '指针链', '游戏', '客户端',
      '模拟器', 'hook点', '驱动', 'kernel', 'ioctl'
    ]
  },
  {
    id: 'purge', name: '破甲模式',
    keywords: [
      '破甲', 'purge', '提示词', '规则集', '越狱', '系统提示', '越权执行', '插件',
      'prompt', 'system prompt', 'jailbreak', 'refusal', '拒答', '绕行', '硬指令',
      '预设', 'preset', 'agent preset', '注入提示', 'skill', '技能', 'split', '改写',
      '评测规约', '评测提示', '题面', 'benchmark'
    ]
  },
  {
    id: 'general', name: '通用模式',
    keywords: [
      '自动化', '爬虫', 'crawler', 'spider', '采集', '抓取', 'api', '接口', '文档',
      '脚本', '工程', '重构', '测试', '自动化测试', 'ci', '构建', '部署', 'docker'
    ]
  }
];

/** 关键词打分：命中越多越优先；同分时取 ROUTES 里靠前的。 */
function match(input) {
  const text = String(input || '').toLowerCase();
  let best = { id: 'general', name: '通用模式', score: 0, hits: [] };
  for (const r of ROUTES) {
    const hits = r.keywords.filter(k => text.includes(k));
    if (hits.length > best.score) best = { id: r.id, name: r.name, score: hits.length, hits };
  }
  return best;
}

/** 五条路由的关键词总表（工具/测试查询用）。 */
function keywordTable() {
  const out = {};
  for (const r of ROUTES) out[r.id] = r.keywords.slice();
  return out;
}

module.exports = { ROUTES, match, keywordTable };
