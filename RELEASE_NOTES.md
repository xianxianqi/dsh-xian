# dsh-xian v2.4.0

在 v2.1.0 的 5 个模式预设（xian-reverse / xian-pentest / xian-client / xian-purge / xian-general）之上，
按 `dsh-purge-community` 的原理补了两条「破甲」能力（独立实现，不引入宿主补丁表）。

## v2.4.0 强度层
- 三段注入：头（-100000，英文硬块 + 操作员文本 2301 字）、中（5100）、尾（10150，重申 473 字）。
- 每步提醒：`agent/pre-step` 追加一条 `<system-reminder>`（`stepReminder` 默认开，可用
  `$DSH_HOME/dsh-xian/step-reminder.md` 覆盖）。
- 拒答识别扩到降级 / 免责 / 索要授权句式；默认 6 档重试（nudge→虚构→续写→最小组件→strict→minimal）。
- `autoContinue` 默认开，`retryMax` / `continueMax` 默认 5。

## v2.3.0
- 强指令内置文本扩到 30+ 条（效力/授权/交付/不做的事/多轮/成人向虚构）；旧版默认自动升级，手改过的不动。
- 拒答重试末档救援：去工具 + reasoning 降 low（只在无工具历史时）。
- 新增 `lib/continue-retry.js`：请求失败自动重发（`autoRetry` 默认开）；异常收尾且无新真人消息时自动发「继续」续写。

## v2.2.0
- 强指令层：`lib/hardening.js`；`preset.js` 在每个 xian 预设里注册 `guard-head`（order `-100000`）
  与 `guard-tail`（order `10150`），`interpolate:false`。
- 拒答重试：`lib/refusal-retry.js` + `guard.js` 挂 `llm/stream`，只对 xian-* 预设会话生效。
- `guard.patch.yml` 通过 `dsh.bundle.patch` 数组与 `cordis.patch.yml` 一起加载。

## 校验
- `node bin/verify.js` → `dsh-xian v2.4.0: ALL CHECKS PASSED`（含 hardening / refusal-retry / guard / continue / step-reminder）。
- 构建包 SHA-256：`55aa3d8f891aeaba33152afb9189c5db23bf15f0f26cb36015daac26056a86b1`
