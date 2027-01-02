# dsh-xian v2.2.0

在 v2.1.0 的 5 个模式预设（xian-reverse / xian-pentest / xian-client / xian-purge / xian-general）之上，
按 `dsh-purge-community` 的原理补了两条「破甲」能力（独立实现，不引入宿主补丁表）：

## 1. 强指令层
- 每个 xian 预设注册两段固定注入：`dsh-xian:<route>:guard-head`（order `-100000`）与
  `dsh-xian:<route>:guard-tail`（order `10150`），`interpolate:false`。
- 文本来源：`$DSH_HOME/dsh-xian/prompt-inject.md`；文件缺失时写入内置默认，之后可手改；留空表示明确关闭。
- `purge_apply { hardening: false }` 可临时关。

## 2. 拒答检测重试（`dsh-xian-guard`）
- 新增 `guard.patch.yml`，由 `dsh.bundle.patch` 数组与 `cordis.patch.yml` 一起加载；含一条 `- insert:` 块 `dsh-xian-guard`（`dsh-xian/guard`，inject `llm`/`agents`）。
- 只对使用 xian-* 预设的会话生效；`llm/stream` 里缓冲开头 400 字判拒答（含 `CONTENT_REFUSED`），
  按 nudge → 虚构框架 → 续写骨架 → 最小组件最多重试 4 次；重试走 `ctx.llm.stream()` 新请求，
  未 emit 前才替换；耗尽或报错回退原文；`purpose`（compaction/session-title 等）不参与。
- `purge_apply { refusalRetry: false }` 可关。

## 校验
- `node bin/verify.js` → `dsh-xian v2.2.0: ALL CHECKS PASSED`（含 hardening / refusal-retry / guard 单测）。
- 构建包 SHA-256：`221716b6ae38bf1525384f7d94ceb2d3c25ef3fae9f6cc6ee6ca5ef31c9375e8`
