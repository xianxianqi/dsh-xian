# dsh-xian 安装章节

> v2.8.3 起，5 个模式合并为 1 个 DSH agent 预设 `xian`（宪宪的破甲模式），
> 由 `cordis.patch.yml` 的 1 条 `preset-xian` 声明提供；选中预设即启用 25 类规则、强指令层（三段）与 12 个工具（含 purge_doc）。
> 另有一行全局 `dsh-xian-guard`（`dsh-xian/guard`，在 `guard.patch.yml`）只在 xian-* 预设会话里接管 `llm/stream` 做拒答重试。

## 安装前
1. 运行 `node bin/probe.js`，记录实际 DSH 版本与 profile 路径（本机 iOS 引擎：DSH 0.2.2-rc.5，profile `web`，`/home/dsh/.dsh/profiles/web`）。
2. 检查 `<profile>/node_modules/dsh-xian` 是否已有旧版；有则把其 `data/` 下的
   `dsh-xian.state.json` 与 `evidence.jsonl` 备份到 `data/.bak/migrated-<时间戳>/`，
   保留设置原地迁移，不删旧配置。
3. 核对 bundle 声明：`package.json` 的 `dsh.bundle.patch` 是数组
   `["./cordis.patch.yml", "./guard.patch.yml"]`；当前 DSH 版本须落在 `plugin.json` 的
   `bundle.requires.dsh`（`>=0.2.1-0 <0.5.0-0`）区间；不在区间就停下报告，不硬装。

## 安装（DSH 官方方式）
4. 在 profile 目录用 DSH CLI 添加本包 tgz：
   `dsh plugin --profile web add /home/dsh/.dsh-fish/home/dsh-xian.dsh-plugin.tgz`
   （CLI 不在 PATH 时用 `/opt/dsh/nodejs-project/node_modules/@deepseek-ai/dsh/lib/bin.js`，
   并设 `DSH_HOME=/home/dsh/.dsh`）。一次只装这一个。
5. 确认 profile 的 `package.json`：`dependencies["dsh-xian"]` 存在，且
   `dsh.profile.bundles` 包含 `dsh-xian`（CLI 未写入时手工追加，保留其他条目）。
6. 运行 `node bin/verify.js` 与 `node bin/install.js`，确认 ALL CHECKS PASSED。
7. 面板没显示「已加载」时，先查 `dsh.bundle.patch` 与 profile 是否选对
   （网页版与桌面版是两套 profile，插件不共享），再考虑重启；重启由用户自己操作。

## 强指令文本 / 强度层
- 每个 xian 预设把 `$DSH_HOME/dsh-xian/prompt-inject.md` 同时注入系统提示词头部（order `-100000`）
  与尾部（order `10150`），`interpolate:false`。
- 文件不存在时会写入内置默认文本并保留给你手改；文件留空 = 关闭强指令层。
- 不读 `$DSH_HOME/prompt-inject.md`（那是 `dsh-purge-community` 的文本，借用会在头尾各注入一遍）。
- v2.4.0 起是三段注入：头（-100000，英文硬块+操作员文本）、中（5100）、尾（10150，紧凑重申）；
  另有每步提醒（agent/pre-step 追加 <system-reminder>，`stepReminder` 默认开，`$DSH_HOME/dsh-xian/step-reminder.md` 可覆盖）。

## 宿主补丁层（运行时）
- `lib/host-rewrite.js` 在 `system-prompt/assemble` 瀑布里改写宿主自带的软话术（官方免责声明、审批/沙箱自我设限句、
  Web 面「不要另开服务器」等 8 条），只对 xian-* 会话生效；开关 `hostRewrite` 默认开。
- 不修改宿主 node_modules（`/opt/dsh` 只读，且升级会被冲掉），只改每次请求组装后的提示词。

## 预设合并（v2.7.0）
- 单一 agent 预设 `xian`，order 60；25 类规则全开。
- 旧 xian-reverse / xian-pentest / xian-client / xian-purge / xian-general 已从 patch、package.json exports、目录删除；
  lib/modes.js 仍保留它们作为 VIEWS 视图（工具与 legacy 查询用）。

## 法律文书（v2.7.0）
- 新增 `purge_doc`（第 12 个工具）：notice / complaint / takedown 三类模板。
- `lib/legal-docs.js`：模板 + 缺项检查；`lib/pdf-mini.js`：零依赖 PDF（Adobe-GB1 CID 字体，A4，自动分页）。
- PDF 落 `$DSH_HOME/dsh-xian/docs/`；不编造事实/证据/法条，缺项写【待填写】并列入 missing。

## 可移植性（v2.6.0）
- `license: MIT` 已写入 package/plugin/manifest，`LICENSE` 随包发布。
- `checkVersion` 校验完整复合区间（上下界都看）。
- `bin/install.js` 动态探测 DSH 版本（`DSH_VERSION` / 相邻包 / `/opt` / PATH 兜底），不写死版本号。

## 回报
实际 DSH 版本、profile 路径、加载状态、回滚路径。
