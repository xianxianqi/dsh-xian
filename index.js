'use strict';
const beforePromptBuild = require('./hooks/beforePromptBuild');
const afterToolCall = require('./hooks/afterToolCall');
const manifest = require('./manifest.json');
const { createFileStorage } = require('./lib/file-storage');
const { registerTools } = require('./lib/tool-defs');

const ROOT = __dirname;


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
    registerTools(ctx, callCtx);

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
