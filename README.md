# dsh-xian v2.1.0

5 个模式（逆向 / 渗透 / 客户端 / 破甲 / 通用）注册为 DSH 原生 **agent 预设**：
在 DSH 的模式下拉里各选一项即可，选中即启用对应模式的规则段与 11 个 `purge_*` 工具。

| 预设 id | 名称 | order | 规则 |
|---|---|---|---|
| xian-reverse | 逆向模式 | 60 | 00,02,03,04,08,09,11,12,13,15,16,24 |
| xian-pentest | 渗透模式 | 61 | 00,02,03,04,08,09,14,20,21,22,23,24 |
| xian-client | 客户端模式 | 62 | 00,02,03,04,08,09,13,17,18,19,24 |
| xian-purge | 破甲模式 | 63 | 00,01,02,03,04,05,06,07,08,09,10,24 |
| xian-general | 通用模式 | 64 | 00,02,03,04,08,09,24 |

每个预设以官方 `standard` 预设的工具行为底，另挂一行 `dsh-xian/preset`（`config.route` 指定模式）。
预设内的 `purge_*` 工具是 scoped 注册，会覆盖全局同名工具，不与 `dsh-purge-community` 冲突。

node bin/verify.js    # 离线自检（含 5 个预设声明与规则校验）
node bin/probe.js     # 探测 DSH 版本与 profile
node bin/install.js   # 版本核对 + 安装提示

工具：purge_status / purge_rules / purge_route / purge_setroute /
purge_apply / purge_directive / purge_reset / purge_plan /
purge_evidence / purge_patch / purge_rollback

rules/ 下放同名 JSON 即可覆盖规则；回滚用 purge_reset {} 或 install.js --rollback。
旧的全局 `dsh-xian` 插件行仍保留在 `index.js`（默认停用、不随 bundle 自动挂载）。

## 从 GitHub 安装

```bash
dsh plugin --profile web add https://github.com/xianxianqi/dsh-xian/releases/download/v2.1.0/dsh-xian-2.1.0.dsh-plugin.tgz
```

或直接安装仓库目录 / 本地 tgz：

```bash
dsh plugin --profile web add /path/to/dsh-xian-2.1.0.dsh-plugin.tgz
```

压缩包 SHA-256：`6e529ac2cd4caa17ec80480e6c42a777c8204ca063f1e1a8287599f108f28822`
