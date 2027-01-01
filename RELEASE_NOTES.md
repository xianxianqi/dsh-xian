# dsh-xian v2.1.0

5 个模式注册为 DSH 原生 agent 预设（xian-reverse / xian-pentest / xian-client / xian-purge / xian-general），
选中预设即启用对应规则段与 11 个 scoped `purge_*` 工具；不再与 `dsh-purge-community` 的全局工具重名冲突。

- 安装：克隆本仓库后 `dsh plugin --profile web add <仓库目录>/dsh-xian`
- 或打包：`tar -czf dsh-xian-2.1.0.dsh-plugin.tgz dsh-xian`，再把 tgz 加到 profile
- 校验：`node dsh-xian/bin/verify.js`
- 本机构建包 SHA-256：`6e529ac2cd4caa17ec80480e6c42a777c8204ca063f1e1a8287599f108f28822`
