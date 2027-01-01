# dsh-xian v2.0.0

自研 AI 破甲全栈整合包（DSH Host-only 插件）。默认停用，启用后生效；提供 25 类可覆盖 Scoped Rules、意图映射路由、capabilityProtocol、子代理编排、SHA-256 证据链，以及带备份回滚的宿主补丁。

要求 DSH `>=0.2.1 <0.5.0`（当前在 **0.2.2-rc.5** 上验证）。Node.js `>=18`，CommonJS，无需构建。

## 安装

在已安装 DSH 的机器上执行：

```bash
dsh plugin --profile web add github:xianxianqi/dsh-xian
```

- 桌面版把 `web` 换成 `desktop`（网页版与桌面版是两套 profile，插件不共享）。
- 也可以锁定提交：`github:xianxianqi/dsh-xian#<40位commit sha>`。
- 安装后重启 DSH 使插件生效；重启由你自己操作。
- 插件自带 `cordis.patch.yml`，安装后会自动加入 profile 的 bundle 列表，不需要手工改 `cordis.patch.yml`。
- 纯 JS 包没有 `prepare` 构建脚本，不需要 pnpm 的 `allowBuilds` 授权。

## 启用与使用

插件默认停用（`active: false`），此时不向系统提示词注入任何内容。通过工具启用和配置：

| 工具 | 作用 |
|---|---|
| `purge_status` | 查看状态、启用状态、规则与能力表 |
| `purge_apply` | 启用/停用、设置注入模式（`replace` / `prepend` / `append`）与自定义指令 |
| `purge_rules` | 按 id 白名单启用 25 类 Scoped Rules（留空=全部） |
| `purge_route` | 测试一段文本映射到哪条任务路由 |
| `purge_setroute` | 固定任务路由，或设回 `auto` |
| `purge_directive` | 追加一条自定义指令 |
| `purge_reset` | 停用并恢复默认规则集与原始系统提示词 |
| `purge_plan` | 生成子代理编排计划 |
| `purge_evidence` | 校验本地证据库 SHA-256 哈希链 |
| `purge_patch` | 带备份的宿主补丁 |
| `purge_rollback` | 按备份路径回滚宿主补丁 |

`rules/` 下放同名 JSON 即可覆盖某条规则，例如 `rules/24-style.json`：

```json
{ "id": "24-style", "text": "自定义规则正文" }
```

## 离线自检

在插件目录执行：

```bash
node bin/verify.js    # 离线自检，输出 dsh-xian v2.0.0: ALL CHECKS PASSED
node bin/probe.js     # 探测 DSH 版本与 profile
node bin/install.js   # 版本核对 + 安装提示
```

## 存储与卸载

- 状态文件：插件目录下 `data/dsh-xian.state.json`。
- 证据链：插件目录下 `data/evidence.jsonl`（运行时生成，不随仓库提交）。
- 卸载：`dsh plugin --profile web remove dsh-xian`。
- 回滚：`purge_reset {}`，或 `node bin/install.js --rollback <备份路径>`。

## 已知限制

- `ui/panel.html` 目前是占位面板，使用 `window.dsh.pluginAPI`，当前 DSH 版本没有该 API，未接入设置页；设置请通过上表工具完成。
- `manifest.json`、`plugin.json` 仅供包内脚本（`bin/verify.js`、`bin/install.js`、`lib/hostpatch.js`）读取，DSH 加载以 `package.json` 与 `cordis.patch.yml` 为准。

## License

MIT
