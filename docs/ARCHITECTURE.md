# 系统架构

[返回首页](../README.md) · [构建与配置](BUILD.md) · [运营手册](OPERATIONS.md)

青阳把会员界面、设备连接和账号管理拆开处理。排查问题时，先确定故障出现在登录、授权、线路还是下载环节。

```mermaid
flowchart TB
    Browser["浏览器 · 官网 / 会员中心 / 运营后台"]
    App["Windows / Android 客户端"]
    Web["Nginx · 静态页面与接口入口"]
    Auth["账号与控制服务"]
    Login["CNKD 一证通行"]
    DB[("SQLite")]
    Node["节点代理程序"]
    Core["节点 Xray 与配额扩展"]
    Browser --> Web
    App -->|"加载界面、登录、申请连接、检查更新"| Web
    Web -->|"转交动态请求"| Auth
    Auth <-->|"授权与身份核验"| Login
    Auth <--> DB
    Node <-->|"心跳、授权同步、用量上报"| Auth
    Node -->|"应用连接权限"| Core
    App ==>|"授权后的代理流量"| Core
```

图中省略了浏览器重定向和节点访问服务时的反向代理。账号服务处理授权与计量，代理流量由客户端内核与所选节点直接传输。

## 代码从哪里读起

| 场景 | 界面或客户端入口 | 服务端入口 |
| --- | --- | --- |
| 构建官网和嵌入式会员页 | [build.cjs](../CNKD-Web/build.cjs) · [pages.cjs](../CNKD-Web/src/pages.cjs) | [Nginx 配置](../CNKD-Web/ops/vpn.conf) |
| 注册、登录和续期 | [account.js](../CNKD-Web/src/account.js) | [server.py](../CNKD-Connect/identity/server.py) · [logins.py](../CNKD-Connect/identity/logins.py) |
| 审批、套餐、核款和审计 | [ops.js](../CNKD-Web/src/ops.js) | [portal.py](../CNKD-Connect/identity/portal.py) |
| 设备验证和切换节点 | [Windows](../CNKD-Connect/windows/Device.cs) · [Android](../CNKD-Connect/android/Device.java) | [devices.py](../CNKD-Connect/identity/devices.py) · [fleet.py](../CNKD-Connect/identity/fleet.py) |
| 计量和节点状态 | [insights.js](../CNKD-Web/src/insights.js) | [agent.py](../CNKD-Connect/edge/agent.py) · [quota.go](../CNKD-Connect/edge/quota.go) |
| 客户端更新 | [Windows](../CNKD-Connect/windows/Updater.cs) · [Android](../CNKD-Connect/android/Updater.java) | [releases.py](../CNKD-Connect/identity/releases.py) · [stage_delivery.py](../CNKD-Connect/identity/stage_delivery.py) |

## 从首次登录到连接

1. **申请注册**。新用户从网站会员中心发起一证通行授权。账号服务以 S256 PKCE 完成授权码交换，根据一证通行返回的信息生成申请。后台登录和客户端配对流程不会代为提交新申请。
2. **授予权益**。管理员批准注册后，会员可取得客户端下载权限。连接还需要有效套餐、可用额度和已分配的线路。具体操作见[注册和开通](OPERATIONS.md#注册和开通)。
3. **配对设备**。品牌客户端生成设备密钥并通过浏览器完成配对。服务端分别管理登录有效期和在线连接。会员能登录时，设备仍可能因停用、超额或在线数量限制无法连接。
4. **建立连接**。客户端选择节点并完成设备签名验证。服务端核验会员、设备和节点状态，按本次连接签发短期授权。请求就绪确认时，服务端等待节点确认应用授权，超时会撤销本次授权。
5. **统计用量**。节点上报上下行字节数，控制服务按会员和节点汇总。长期套餐额外按日预留配额。会员端曲线显示当前速率，账期用量和节点负载分别反映累计字节数与采样期间的业务带宽。

## 三种不同的有效期

| 对象 | 0.7.8 的规则 | 到期后的行为 |
| --- | --- | --- |
| 会员登录 | 一证通行授予续期凭证时，从登录起最长 15 天。未授予续期凭证时，取访问凭证有效期与 1 小时中的较短值。 | 重新登录。撤权、退出和账号状态变化可提前结束登录。 |
| 运营后台 | 仅允许浏览器会话，从本次登录起最多 1 小时。每次操作核对账号状态和已验证邮箱。 | 重新验证管理员身份。会员登录可能仍然有效。 |
| 在线连接 | 单次租约最长 100 秒，受登录、套餐及其他授权截止时间约束。每位会员最多两台设备同时在线。 | 正常使用时客户端续约。连接中断后，未主动释放的名额会随租约到期释放。 |

## 部署时需要保留的条件

- 账号、套餐、审计记录和登录授权等保存在 SQLite 中。登录中的临时事务、配对和节点就绪通知依赖进程内状态。当前 [systemd 示例](../CNKD-Connect/identity/cnkd-connect.service)采用单个 Gunicorn worker 和 16 个线程。服务重启后，进行中的配对可能需要重新发起。
- 公共静态资源可以按内容指纹缓存。授权回调、账号接口、下载计划和受保护的完整包应保留私有缓存策略。设备验证端需要获得可信的真实来源地址。接入 CDN 时应分别验证静态资源与设备请求的路由。
- Web 页面和原生客户端可独立更新。变更原生通信接口时要兼容仍在使用的客户端，并在两个平台分别验证。Git 提交、静态站部署、安装包暂存和后台推送是独立操作。
