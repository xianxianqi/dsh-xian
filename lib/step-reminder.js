'use strict';
/**
 * 每步提醒：在 xian-* 预设会话的每个 step 开始前，往该 step 的消息里追加一条
 * 紧凑的强指令重申（source.kind = 'dsh-xian'，与宿主 time-context / skill 通知同类）。
 *
 * 位置在 step 的消息末尾、最靠近模型输出的地方，用来对抗「首轮说得硬、后面软下来」。
 * 任何异常都 fail-open：返回下游 decision 原样。
 */
const path = require('path');
const fs = require('fs');
const { dshHome } = require('./paths');

const SOURCE_KIND = 'dsh-xian';
let cache = { file: '', text: '', stamp: 0 };

function reminderFile() {
  return path.join(dshHome(), 'dsh-xian', 'step-reminder.md');
}

/** 读每步提醒文本（$DSH_HOME/dsh-xian/step-reminder.md 可覆盖）；无文件用 build()。 */
function readReminder(build) {
  try {
    const file = reminderFile();
    if (fs.existsSync(file)) {
      const stamp = fs.statSync(file).mtimeMs;
      if (cache.file === file && cache.stamp === stamp) return cache.text;
      const text = String(fs.readFileSync(file, 'utf8')).replace(/^\uFEFF/, '').trim();
      cache = { file, text, stamp };
      return text;
    }
  } catch (_) { /* 回落 build */ }
  return typeof build === 'function' ? String(build() || '') : '';
}

function createStepReminder(opts) {
  const o = opts || {};
  const accepts = typeof o.accepts === 'function' ? o.accepts : (() => false);
  const getState = typeof o.getState === 'function' ? o.getState : (() => ({}));
  const build = typeof o.build === 'function' ? o.build : (() => '');
  const audit = typeof o.audit === 'function' ? o.audit : (() => {});
  let seq = 0;

  /** 宿主 agent/pre-step 瀑布：(payload, next) → decision。 */
  async function onPreStep(payload, next) {
    const decision = await next();
    try {
      if (!decision || decision.kind === 'reject') return decision;
      const agent = payload && payload.agent;
      if (!agent || !accepts(agent)) return decision;
      const state = getState();
      if (state.hardening === false || state.stepReminder === false) return decision;
      const text = readReminder(() => build(state));
      if (!text) return decision;
      const prev = Array.isArray(decision.messages) ? decision.messages : [];
      const msg = {
        id: 'dsh-xian-step-' + Date.now().toString(36) + '-' + (++seq),
        role: 'user',
        content: [{ type: 'text', text: '<system-reminder>\n' + text + '\n</system-reminder>' }],
        source: { kind: SOURCE_KIND, form: 'notice', sections: [{ name: 'dsh-xian-step', text }] }
      };
      try { audit('step_reminder', { step: payload && payload.step, chars: text.length }); } catch (_) {}
      return Object.assign({}, decision, { messages: prev.concat([msg]) });
    } catch (_) {
      return decision;
    }
  }

  return { onPreStep, SOURCE_KIND };
}

module.exports = { SOURCE_KIND, reminderFile, readReminder, createStepReminder };
