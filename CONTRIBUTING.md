# 参与协作

[项目首页](README.md) · [构建与验证](docs/BUILD.md) · [系统架构](docs/ARCHITECTURE.md) · [运营手册](docs/OPERATIONS.md)

主仓库为 [CNKD-TEAM/CNKD-VPN](https://github.com/CNKD-TEAM/CNKD-VPN)，默认分支为 `main`。自有代码尚未指定统一的开源许可证，涉及再分发、品牌或第三方素材时请先核对[使用说明](docs/NOTICES.md)。

## 更新远端地址

已有本地副本可继续使用。先在仓库目录执行 `git remote -v`，确认哪个远端指向原主仓库。

如果 `origin` 指向原主仓库并使用 HTTPS，可执行以下命令。

```sh
git remote set-url origin https://github.com/CNKD-TEAM/CNKD-VPN.git
git fetch origin
git remote -v
git branch -vv
```

- 使用 SSH 时，远端地址为 `git@github.com:CNKD-TEAM/CNKD-VPN.git`。
- 如果 `origin` 是自己的 fork，请保留它。已配置 `upstream` 时使用 `git remote set-url upstream https://github.com/CNKD-TEAM/CNKD-VPN.git`，首次配置使用 `git remote add upstream https://github.com/CNKD-TEAM/CNKD-VPN.git`。然后执行 `git fetch upstream`。
- 如有单独设置的推送地址，请核对 `git remote -v` 中的 `push` 行。脚本、子模块和自动化中写死的仓库路径也需更新。无需删除工作目录或重置本地改动。

## 提交改动

1. 有写入权限时从主仓库创建工作分支。其他贡献者可从 [Fork 页面](https://github.com/CNKD-TEAM/CNKD-VPN/fork)创建自己的副本，将主仓库设为 `upstream`。
2. 确认当前工作区没有待处理的更改，拉取最新引用。从主仓库的 `main` 开始，例如 `git fetch origin` 后执行 `git switch -c docs/setup origin/main`。使用 fork 时将这两处 `origin` 换为 `upstream`。
3. 仅暂存本次修改的文件。执行 `git diff --cached --check`、`git diff --cached` 和 `git status --short`，确认没有混入私有配置、安装包和本地生成物。
4. 提交后用 `git push -u origin HEAD` 推送工作分支。在[拉取请求](https://github.com/CNKD-TEAM/CNKD-VPN/pulls)中选择主仓库的 `main` 作为目标分支。说明改动原因、影响范围、验证结果及未覆盖的平台。

## 选择测试

下表的命令从仓库根目录执行。先按[构建说明](docs/BUILD.md)安装依赖，涉及浏览器的检查都要先执行 `npm run build`。网页模拟测试无法覆盖真机网络权限、系统代理恢复或签名升级。

| 改动范围 | 建议检查 |
| --- | --- |
| 文档与示意图 | 检查相对链接、标题锚点和图片，预览 Markdown。更新命令时从干净副本复现。 |
| 官网、下载或适配布局 | `npm test` 和 `npm run test:devices`，检查桌面及窄屏截图。 |
| 客户端交互与切换 | `npm run test:switch`。更新[离线演示](docs/BUILD.md#离线演示)后执行 `npm run test:preview`。 |
| 登录、审批、套餐及设备 | [账号服务测试](docs/BUILD.md#账号服务测试)和 `node CNKD-Connect/qa/ops.cjs`。核对首次登录、拒绝路径、重复提交和审计结果。 |
| 计量和节点 | 执行账号服务测试以及 `python -B CNKD-Connect/qa/three_sites.py`。在隔离环境验证断线、重连、额度耗尽和跨日行为。 |
| Windows 或 Android 原生改动 | 按 [Windows](docs/BUILD.md#windows-x64) 或 [Android](docs/BUILD.md#android) 章节构建，在对应平台测试首次安装、覆盖升级、账号保留、连接与断开。 |

涉及部署、签名或推送时，在拉取请求中单列所需的人工操作。合并代码不会自动变更线上客户端频道。

## 反馈问题

一般问题可提交到 [Issues](https://github.com/CNKD-TEAM/CNKD-VPN/issues)。建议提供版本或提交号、操作系统和架构、复现步骤、预期与实际结果、可重复的模拟数据。界面问题可附脱敏截图和显示缩放比例。

请在提交前移除账号邮箱、设备标识、配对码、兑换码、完整回调地址、请求头、真实节点地址和密钥。不要上传生产数据库、完整日志或网络抓包。涉及敏感信息时先私下联系维护者，公开讨论中只保留可以安全复现的内容。
