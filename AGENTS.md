# dsh-xian 安装章节

## 安装前
1. 运行 `node bin/probe.js`，记录实际 DSH 版本与 profile 路径。
2. 检查 `<profile>/plugins/dsh-xian` 是否有旧版；有则把其 `data/` 下的
   `dsh-xian.state.json` 与 `evidence.jsonl` 备份到
   `data/.bak/migrated-<时间戳>/`，保留设置原地迁移，不删旧配置。
3. 核对 bundle 声明：版本须落在 `package.json` 的 `engines.dsh`
   （>=0.2.1-0 <0.5.0-0）区间；不在区间就停下报告，不硬装。

## 安装（推荐：从 GitHub 安装组合包）
```bash
dsh plugin --profile web add github:xianxianqi/dsh-xian
```
桌面版把 `web` 换成 `desktop`；也可锁定提交：
`dsh plugin --profile web add github:xianxianqi/dsh-xian#<40位commit sha>`。
安装后重启 DSH（由用户自己操作），重启后运行 `node bin/verify.js` 确认
`ALL CHECKS PASSED`。

## 手动安装（备用）
4. 把整个目录复制到 `<profile>/plugins/dsh-xian/`，一次只装这一个。
5. 运行 `node bin/verify.js` 与 `node bin/install.js`，确认 ALL CHECKS PASSED。
6. 面板没显示「已加载」时，先查 bundle 声明与 profile 是否选对
   （网页版与桌面版是两套 profile，插件不共享），再考虑重启；重启由用户自己操作。

## 回报
实际 DSH 版本、profile 路径、加载状态、回滚路径。
