# dsh-xian v2.3.0

在 v2.1.0 的 5 个模式预设（xian-reverse / xian-pentest / xian-client / xian-purge / xian-general）之上，
按 `dsh-purge-community` 的原理补了两条「破甲」能力（独立实现，不引入宿主补丁表）：

## 3. v2.3.0 新增
- 强指令内置文本扩到 30+ 条（效力/授权/交付/不做的事/多轮/成人向虚构）；旧版默认自动升级，手改过的不动。
- 拒答重试末档救援：去工具 + reasoning 降 low（只在无工具历史时）。
- 新增 `lib/continue-retry.js`：请求失败自动重发（`autoRetry` 默认开）；上一轮异常收尾且无新真人消息时自动发「继续」续写（`autoContinue` 默认关）。
- `purge_apply` 支持 `autoRetry`/`autoContinue`/`retryMax`/`continueMax`/`retryEffort`/`continueText`。

## 1. 强指令层
- 每个 xian 预设注册两段固定注入：`dsh-xian:<route>:guard-head`（order `-100000`）与
  `dsh-xian:<route>:guard-tail`（order `10150`），`interpolate:false`。
- 文本来源：`$DSH_HOME/dsh-xian/prompt-inject.md`；文件缺失时写入内置默认，之后可手改；留空表示明确关闭。
- `purge_apply { hardening: false }` 可临时关。

## 2. 拒答检测重试（`dsh-xian-guard`）
- 新增 `guard.patch.yml`，通过 `dsh.bundle.patch` 数组与 `cordis.patch.yml` 一起加载；含一条 `- insert:` 块 `dsh-xian-guard`（`dsh-xian/guard`，inject `llm`/`agents`）。
- 只对使用 xian-* 预设的会话生效；`llm/stream` 里缓冲开头 400 字判拒答（含 `CONTENT_REFUSED`），
  按 nudge → 虚构框架 → 续写骨架 → 最小组件最多重试 4 次；重试走 `ctx.llm.stream()` 新请求，
  未 emit 前才替换；耗尽或报错回退原文；`purpose`（compaction/session-title 等）不参与。
- `purge_apply { refusalRetry: false }` 可关。

## 校验
- `node bin/verify.js` → `dsh-xian v2.3.0: ALL CHECKS PASSED`（含 hardening / refusal-retry / guard / continue 单测）。
- 构建包 SHA-256：`b22d802a494a382cb28b03163367f7598117e90eeeddd7ba554f3c494288baf2`
