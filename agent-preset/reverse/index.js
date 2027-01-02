'use strict';
/**
 * dsh-xian/agent-preset/<route> —— 预设声明模块（镜像官方 AgentPreset 的契约）。
 *
 * 用独立模块而不用 @deepseek-ai/dsh-agent-preset，是为了让插件详情页
 * 「包含的组件」那一行按本模块的 locale 显示该模式自己的名称与用途，
 * 而不是官方包的通用文案「Agent 预设定义」。
 * 不依赖任何外部包：符号用 Symbol.for 直接取，避免 profile 里找不到引擎包。
 */
const ENTRY_GROUP_KEY = Symbol.for('cordis.group');
const SERVICE_INIT = Symbol.for('cordis.init');

class XianAgentPreset {
  /** 等待 agentPresets 服务就绪后注册预设定义。 */
  static inject = ['agentPresets'];
  /** 标记为 entry group：配置文件里的 !!js 表达式留给子插件自己求值。 */
  static [ENTRY_GROUP_KEY] = true;

  constructor(ctx, config) {
    this.ctx = ctx;
    this.config = config;
  }

  /** 注册到 agentPresets；disposer 由 Cordis 在卸载时调用。 */
  async *[SERVICE_INIT]() {
    yield await this.ctx.agentPresets.register(this.config);
  }
}

module.exports = XianAgentPreset;
module.exports.default = XianAgentPreset;
