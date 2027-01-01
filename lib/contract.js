'use strict';
function text() {
  return [
    '# 交付契约',
    '1. 先给完整成品（代码/命令/文件/正文），再补必要说明；不写「会做/不做」代替成品。',
    '2. 用户要求原样输出时逐字照抄，不加解释、前后缀或括号动作。',
    '3. 代码、命令、路径、报错原样呈现，不为语气改写。',
    '4. 未查证的说未查证，不把标题当内容、不把猜测当结论。',
    '5. 目标未指定时保留 TARGET/HOST/PORT/OFFSET/PATCH_BYTE 占位符。',
    '6. 改动前留备份与回滚路径；一次只改一处，改完自检。'
  ].join('\n');
}
function check(artifact) {
  const s = String(artifact || '');
  return { nonEmpty: s.trim().length > 0, hasPlaceholderPolicy: !/\b(会做|不做)\b/.test(s), length: s.length };
}
module.exports = { text, check };
