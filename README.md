# CNKD 青阳网络代理

Windows 和 Android 共用一套会员界面。会员可选择线路、查看流量和套餐、检测应用首包时间。运营人员在独立后台处理审批、套餐、兑换码、设备和更新发布。

**源码版本 0.7.8**　·　[更新与验收](docs/RELEASE-0.7.8.md)　·　[优化路线图](docs/ROADMAP.md)　·　[CNKD-TEAM](https://github.com/CNKD-TEAM)　·　[官网](https://vpn.cnkd.fun/)　·　[构建与验证](docs/BUILD.md)　·　[运营手册](docs/OPERATIONS.md)　·　[参与协作](CONTRIBUTING.md)

![Windows 和 Android 的本地模拟界面，包含线路选择、实时流量曲线和代理模式](docs/clients.webp)

## 从哪里开始

| 你想做什么 | 入口 |
| --- | --- |
| 使用青阳服务 | 在[会员中心](https://vpn.cnkd.fun/app/)通过一证通行申请注册。审批后从「概览」下载 Windows x64 或 Android 10+ 客户端，连接前还需有效套餐和线路授权。 |
| 体验界面 | [本地查看官网](#本地查看官网)或[生成离线演示](docs/BUILD.md#离线演示)。无需注册，可分别查看客户端、会员中心和运营后台。 |
| 开发和排查问题 | 阅读[系统架构](docs/ARCHITECTURE.md)，按[改动范围选择测试](CONTRIBUTING.md#选择测试)。 |
| 部署和运营 | 先核对[私有配置](docs/BUILD.md#私有配置边界)，再按[运营手册](docs/OPERATIONS.md)检查审批、授权、计量和更新。 |

## 本地查看官网

准备好 Git、Node.js 22 或更高版本和 npm 后执行以下命令。已有旧仓库副本可以直接[更新远端地址](CONTRIBUTING.md#更新远端地址)。

```sh
git clone https://github.com/CNKD-TEAM/CNKD-VPN.git
cd CNKD-VPN
npm ci
npm run build
```

打开 `CNKD-Web/offline/index.html` 查看官网，或打开 `CNKD-Web/offline/preview/index.html` 体验交互演示。部署用静态文件位于 `CNKD-Web/dist/`。

![青阳官网与客户端模拟操作区](docs/site.webp)

## 源码导航

| 模块 | 源码入口 | 主要内容 |
| --- | --- | --- |
| 官网 | [CNKD-Web](CNKD-Web) | 首页、交互演示、下载、指南、帮助、隐私与条款 |
| 客户端与会员中心 | [account.js](CNKD-Web/src/account.js) · [insights.js](CNKD-Web/src/insights.js) | 登录状态、原生通信、用量、线路、测速 |
| Windows | [windows](CNKD-Connect/windows) | C#、WinForms、WebView2、Mihomo、系统代理恢复 |
| Android | [android](CNKD-Connect/android) | Java、WebView、VpnService、设备密钥与应用内更新 |
| 运营后台 | [ops.cjs](CNKD-Web/src/ops.cjs) · [ops.js](CNKD-Web/src/ops.js) | 审批、套餐、人工核款、设备、节点负载和操作审计 |
| 账号与控制服务 | [identity](CNKD-Connect/identity) | Python、SQLite、OAuth 回调、设备验证、流量、版本分发 |
| 节点服务 | [edge](CNKD-Connect/edge) | 心跳、就绪确认、用量上报、Xray 流量配额扩展 |
| 部署与测试 | [ops](CNKD-Web/ops) · [qa](CNKD-Connect/qa) | Nginx、静态资源、独立测试和离线演示生成器 |

## 运营后台

GitHub 组织权限与青阳后台权限相互独立。管理员通过一证通行验证后，可处理注册申请、核对收款、管理设备和发布客户端更新。下图中的账号、收入、套餐和节点负载均为模拟数据。

![本地运营后台预览](docs/admin.webp)

## 公开版范围

本仓库保留应用逻辑、网站素材、测试、构建和发布脚本。三个节点及设备验证源站的 IPv4 地址使用文档示例值。原有品牌域名、公开 OAuth 入口与更新验签公钥仍可在代码中看到。独立部署需要配置自有服务、设备验证地址和签名环境。

不随仓库分发生产账号、会员记录、密钥、数据库、签名安装包或第三方内核二进制文件。CNKD 一证通行是外部依赖，本仓库提供青阳侧的对接实现。

自有代码尚未指定统一的开源许可证。第三方软件、图片和商标的来源及许可见[素材与第三方组件](docs/NOTICES.md)。
