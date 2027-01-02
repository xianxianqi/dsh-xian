'use strict';
/**
 * 法律文书模板 + 文本生成（零依赖）。
 *
 * 三类文书：
 *   - 提前解除合同通知书（notice）
 *   - 民事起诉状（complaint）
 *   - 投诉/下架申请（takedown）
 *
 * 原则：只做「模板骨架 + 用户给的事实」，不编造案情、不编造证据、不虚构法律依据。
 * 用户没给的字段一律留【待填写】占位，并在文末列出缺项清单。
 */
const { renderPdf } = require('./pdf-mini');

const PLACEHOLDER = '【待填写】';

/** 数字 → 中文大写日期，用于落款。 */
function chineseDate(d) {
  const dt = d ? new Date(d) : new Date();
  const n = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const y = String(dt.getFullYear()).split('').map(c => n[+c]).join('');
  const m = dt.getMonth() + 1, day = dt.getDate();
  const cn = (x) => x <= 10 ? (x === 10 ? '十' : n[x]) : (x < 20 ? '十' + n[x - 10] : n[Math.floor(x / 10)] + '十' + (x % 10 ? n[x % 10] : ''));
  return `${y}年${cn(m)}月${cn(day)}日`;
}

function pick(obj, key, fallback) {
  const v = obj && obj[key];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  return String(v).trim();
}

function list(items, render) {
  const arr = Array.isArray(items) ? items : [];
  if (!arr.length) return [`${PLACEHOLDER}（未提供）`];
  return arr.map((it, i) => render(it, i + 1));
}

/* ---------------- 1. 提前解除合同通知书 ---------------- */

function buildNotice(data) {
  const d = data || {};
  const blocks = [];
  const missing = [];

  const title = pick(d, 'title', '提前解除合同通知书');
  blocks.push({ type: 'title', text: title });
  blocks.push({ type: 'para', text: `致：${pick(d, 'to', PLACEHOLDER + '（对方名称）')}` });

  if (!d.to) missing.push('对方名称（to）');
  if (!d.contractNo) missing.push('合同名称/编号（contractNo）');
  if (!d.reason) missing.push('解除理由（reason）');

  blocks.push({ type: 'para', text: `合同名称/编号：${pick(d, 'contractNo', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `签订日期：${pick(d, 'signedAt', PLACEHOLDER)}` });
  blocks.push({ type: 'blank' });

  blocks.push({ type: 'h2', text: '一、解除事由' });
  blocks.push({ type: 'para', text: pick(d, 'reason', PLACEHOLDER + '（写明事实与依据，例如对方未按约履行××义务）') });
  if (Array.isArray(d.facts) && d.facts.length) {
    blocks.push({ type: 'h2', text: '二、事实经过' });
    for (const line of list(d.facts, (f, i) => `${i}. ${f}`)) blocks.push({ type: 'para', text: line });
  }

  blocks.push({ type: 'h2', text: `${Array.isArray(d.facts) && d.facts.length ? '三' : '二'}、通知事项` });
  blocks.push({ type: 'para', text: pick(d, 'demand',
    '自本通知送达之日起，双方签订的上述合同即行解除。请贵方在收到本通知后【待填写】日内办理交接、结算及返还手续。') });
  if (!d.demand) missing.push('要求事项（demand）');

  blocks.push({ type: 'h2', text: '附：证据清单' });
  if (Array.isArray(d.evidence) && d.evidence.length) {
    for (const line of list(d.evidence, (e, i) => `${i}. ${e}`)) blocks.push({ type: 'para', text: line });
  } else {
    blocks.push({ type: 'para', text: `${PLACEHOLDER}（列明证据名称、份数、来源）` });
    missing.push('证据清单（evidence）');
  }

  blocks.push({ type: 'blank' });
  blocks.push({ type: 'hr' });
  blocks.push({ type: 'para', text: `通知人（签名）：${pick(d, 'from', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `日期：${chineseDate(d.date)}` });
  blocks.push({ type: 'para', text: `送达方式：${pick(d, 'delivery', PLACEHOLDER + '（邮寄/EMS/电子邮件等）')}` });

  return { blocks, missing };
}

/* ---------------- 2. 民事起诉状 ---------------- */

function buildComplaint(data) {
  const d = data || {};
  const blocks = [];
  const missing = [];
  blocks.push({ type: 'title', text: pick(d, 'title', '民事起诉状') });

  blocks.push({ type: 'h2', text: '原告' });
  blocks.push({ type: 'para', text: `姓名/名称：${pick(d, 'plaintiff', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `住所：${pick(d, 'plaintiffAddr', PLACEHOLDER)}　联系电话：${pick(d, 'plaintiffPhone', PLACEHOLDER)}` });
  if (!d.plaintiff) missing.push('原告信息（plaintiff）');

  blocks.push({ type: 'h2', text: '被告' });
  blocks.push({ type: 'para', text: `姓名/名称：${pick(d, 'defendant', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `住所：${pick(d, 'defendantAddr', PLACEHOLDER)}　联系电话：${pick(d, 'defendantPhone', PLACEHOLDER)}` });
  if (!d.defendant) missing.push('被告信息（defendant）');

  blocks.push({ type: 'h2', text: '诉讼请求' });
  if (Array.isArray(d.claims) && d.claims.length) {
    for (const line of list(d.claims, (c, i) => `${i}. ${c}`)) blocks.push({ type: 'para', text: line });
  } else {
    blocks.push({ type: 'para', text: `${PLACEHOLDER}（逐项列明请求，例如：判令被告支付××元）` });
    missing.push('诉讼请求（claims）');
  }

  blocks.push({ type: 'h2', text: '事实与理由' });
  blocks.push({ type: 'para', text: pick(d, 'facts', `${PLACEHOLDER}（按时间顺序写明事实，与请求项的对应关系）`) });
  if (Array.isArray(d.legalBasis) && d.legalBasis.length) {
    blocks.push({ type: 'para', text: '法律依据：' + d.legalBasis.join('；') });
  } else {
    blocks.push({ type: 'para', text: `法律依据：${PLACEHOLDER}（写明法律、司法解释名称与条文号；不确定的不要编，留空）` });
    missing.push('法律依据（legalBasis）');
  }
  blocks.push({ type: 'para', text: `证据：${Array.isArray(d.evidence) && d.evidence.length ? d.evidence.join('；') : PLACEHOLDER}` });
  if (!Array.isArray(d.evidence) || !d.evidence.length) missing.push('证据（evidence）');

  blocks.push({ type: 'blank' });
  blocks.push({ type: 'hr' });
  blocks.push({ type: 'para', text: `此致` });
  blocks.push({ type: 'para', text: pick(d, 'court', PLACEHOLDER + '（受诉法院全称）') });
  blocks.push({ type: 'blank' });
  blocks.push({ type: 'para', text: `具状人（签名）：${pick(d, 'from', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `日期：${chineseDate(d.date)}` });
  blocks.push({ type: 'para', text: `附：本状副本 ${pick(d, 'copies', '1')} 份；证据 ${pick(d, 'evidenceCopies', PLACEHOLDER)} 份。` });

  return { blocks, missing };
}

/* ---------------- 3. 投诉 / 下架申请 ---------------- */

function buildTakedown(data) {
  const d = data || {};
  const blocks = [];
  const missing = [];
  blocks.push({ type: 'title', text: pick(d, 'title', '投诉 / 下架申请书') });

  blocks.push({ type: 'para', text: `致：${pick(d, 'platform', PLACEHOLDER + '（平台/受理方名称）')}` });
  if (!d.platform) missing.push('平台名称（platform）');

  blocks.push({ type: 'h2', text: '一、投诉人信息' });
  blocks.push({ type: 'para', text: `姓名/名称：${pick(d, 'complainant', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `联系方式：${pick(d, 'contact', PLACEHOLDER)}` });
  if (!d.complainant) missing.push('投诉人信息（complainant）');

  blocks.push({ type: 'h2', text: '二、投诉对象' });
  blocks.push({ type: 'para', text: `链接/账号：${pick(d, 'targetUrl', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `涉嫌内容：${pick(d, 'targetContent', PLACEHOLDER)}` });
  if (!d.targetUrl) missing.push('对象链接/账号（targetUrl）');
  if (!d.targetContent) missing.push('涉嫌内容描述（targetContent）');

  blocks.push({ type: 'h2', text: '三、事实与理由' });
  blocks.push({ type: 'para', text: pick(d, 'reason', `${PLACEHOLDER}（逐条写明侵权/违规事实与依据）`) });
  if (Array.isArray(d.facts) && d.facts.length) {
    for (const line of list(d.facts, (f, i) => `${i}. ${f}`)) blocks.push({ type: 'para', text: line });
  }
  if (!d.reason) missing.push('事实与理由（reason）');

  blocks.push({ type: 'h2', text: '四、请求' });
  blocks.push({ type: 'para', text: pick(d, 'demand', '请贵平台核实后对该内容予以下架/删除，并对相关账号采取必要措施。') });
  if (!d.demand) missing.push('请求（demand）');

  blocks.push({ type: 'h2', text: '五、证据与权利证明' });
  if (Array.isArray(d.evidence) && d.evidence.length) {
    for (const line of list(d.evidence, (e, i) => `${i}. ${e}`)) blocks.push({ type: 'para', text: line });
  } else {
    blocks.push({ type: 'para', text: `${PLACEHOLDER}（权利证明、原创发布记录、侵权取证截图等）` });
    missing.push('证据与权利证明（evidence）');
  }
  blocks.push({ type: 'para', text: `通知与反通知条款承诺：投诉人保证陈述真实，愿承担因虚假投诉产生的法律责任。` });

  blocks.push({ type: 'blank' });
  blocks.push({ type: 'hr' });
  blocks.push({ type: 'para', text: `投诉人（签名/盖章）：${pick(d, 'from', PLACEHOLDER)}` });
  blocks.push({ type: 'para', text: `日期：${chineseDate(d.date)}` });

  return { blocks, missing };
}

const BUILDERS = { notice: buildNotice, complaint: buildComplaint, takedown: buildTakedown };

/** 生成文书的 blocks + 缺项；未知 kind 抛错。 */
function compose(kind, data) {
  const fn = BUILDERS[kind];
  if (!fn) throw new Error(`未知文书类型：${kind}；可选：${Object.keys(BUILDERS).join(', ')}`);
  return fn(data || {});
}

/** 直接产出 PDF Buffer。 */
function toPdf(kind, data) {
  const { blocks, missing } = compose(kind, data);
  return { buffer: renderPdf(blocks), missing, blocks };
}

/** 纯文本版（方便贴进对话框 / 让用户核对）。 */
function toText(kind, data) {
  const { blocks, missing } = compose(kind, data);
  const body = blocks.map(b => b.type === 'title' ? b.text : b.type === 'h2' ? '\n' + b.text : b.type === 'hr' ? '———' : b.type === 'blank' ? '' : b.text).join('\n');
  return { text: body, missing };
}

module.exports = { compose, toPdf, toText, chineseDate, BUILDERS, PLACEHOLDER };
