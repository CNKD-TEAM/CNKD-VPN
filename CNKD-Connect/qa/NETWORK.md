# 青阳客户端网络接管验收

新版宿主通过 CNKD-Network/1 启用网络页。旧宿主和普通会员网页继续使用原有功能。网页和原生程序需要配套更新。正式程序从服务端加载会员页，单独替换程序不会更新线上界面。

## 连接和分流

- Windows 的本机端口只监听回环地址。系统代理沿用已有恢复逻辑，不覆盖已有代理和 PAC。
- 虚拟网卡使用 Mihomo 的 IPv4 自动路由、DNS 接管和临时网卡名。它需要管理员权限、原生确认和 IPv4 节点。连接成功前检查本进程监听端口和本次网卡的 IPv4 地址。心跳与上游服务器地址排除在自动路由外。不会同时启用青阳的系统代理。
- 进程直连只在虚拟网卡模式生效，最多 16 个进程名。内核按文件名匹配，不能根据完整路径区分同名进程。处理顺序为进程直连、原有路由策略、默认出口。
- Android 通过系统 VpnService 接管。绕过应用按已安装应用的包名存放在本机，所有账号共用。网页只接收数量。恢复默认网络参数不清空 Android 绕过名单。
- 接管偏好、MTU、DNS 和 Windows 进程名单在用户修改后按账号保存。上次线路只在连接成功后按节点 ID 更新。切换线路保留定时断开期限，主动断开清除期限。计时在原生端执行，设备深度休眠时回调可能推迟到恢复运行。
- 接管范围限 IPv4，不提供 IPv6 接管、强制阻断直连或加密 DNS 保证。启用前检查其他 VPN、手工代理和系统路由。MTU 及 DNS 需要断开后修改。

## 自动检查

在仓库根目录安装依赖并执行 npm run build，然后用 Python 运行 CNKD-Connect/qa/make_preview.py 和 CNKD-Connect/qa/review.py。再执行以下测试。

```powershell
npm run test:profiles
npm run test:network
npm run test:restore
npm run test:switch
npm run test:preview
npm run test:devices
npm test
```

Windows 构建脚本内置隔离注册表、回环连接、Mihomo 配置解析与普通权限拒绝测试。它不会启用 TUN。离线预览使用模拟授权、网卡和速率。

在独立 Android 测试设备上，连接后运行第一条检查，断开后运行第二条。将 SERIAL 和 PACKAGE 替换为测试设备序列号和包名。

```powershell
python CNKD-Connect/qa/check_tunnel.py --serial SERIAL --package PACKAGE --connected
python CNKD-Connect/qa/check_tunnel.py --serial SERIAL --package PACKAGE
```

如果测试包使用了不同的应用 ID，增加参数 --service-package fun.cnkd.qingyang 来指定原有 Java 类命名空间。确认连接时三个检查项均为真，断开后均为假。检查依赖设备的通知授权，不能用其他 VPN 的连接作对照。

0.7.8 额外覆盖以下情况。

1. 在系统设置中找到青阳 VPN，选择断开。检查服务、虚拟网卡和通知消失，页面显示系统断开。开启自动连接时重新打开应用，手动连接前应保持断开。通知栏断开重复相同检查。
2. 在测试环境延迟第二条线路的授权响应。切线等待期间从系统断开，等待迟到的响应，确认旧连接和新授权均释放，且未重新启动 VPN。
3. 开启自动连接并成功连接一次，断开后修改接管方式、DNS 或 MTU，重新打开。核对页面分开显示上次成功和当前设置。恢复原配置并确认后再连接。Android 绕过名单发生变化时只提示检查，该名单不会被旧记录覆盖。

另用 adb shell dumpsys connectivity 核对 DNS、MTU 和 VPN 覆盖的 UID 范围。测试应用内、通知栏、定时断开，切换线路，强制结束进程后重新启动。确认旧会话没有自动复活。

## Windows 管理员环境待验项

在独立测试系统上准备可用的 IPv4 测试节点及配套会员页，记录连接前的网卡、路由、DNS 和系统代理。退出其他 VPN，使用管理员权限运行客户端并明确确认虚拟网卡操作。

1. 分别选择 Mixed、System 和 gVisor，核对网络页显示的 CNKD 网卡名、地址和 MTU。验证普通及绕过进程访问测试服务时的出口，核对 DNS、局域网分流和设备续期。
2. 连接时切换线路，确认旧网卡释放，新网卡可用，定时断开期限不重置。检查托盘、主窗口和倒计时三种断开途径。
3. 对照连接前快照确认无遗留网卡、自动路由、DNS 或代理设置。再覆盖内核意外退出、拒绝授权、网卡创建失败和网络恢复。
