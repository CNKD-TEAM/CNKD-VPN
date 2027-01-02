# 构建与验证

[返回首页](../README.md) · [系统架构](ARCHITECTURE.md) · [运营手册](OPERATIONS.md) · [协作指南](../CONTRIBUTING.md)

下列命令默认从仓库根目录执行。仓库可独立构建网站和本地演示。运行真实客户端连接需要私有配置和账号服务。测试环境请与正式签名、正式客户端的用户数据目录分开。

| 目标 | 需要的环境 | 预期结果 |
| --- | --- | --- |
| [查看官网](#网站与浏览器测试) | Node.js 22+、npm | 可直接打开的 `CNKD-Web/offline/index.html` 和部署目录 `CNKD-Web/dist/` |
| [演示会员与后台](#离线演示) | 网站构建结果、Python 3.11 或 3.12 及依赖 | 三份独立 HTML |
| [验证账号与计量](#账号服务测试) | Python 及依赖 | 临时数据库中的自动化测试 |
| [构建 Windows](#windows-x64) | Windows x64、PowerShell、.NET Framework、Python | Windows 便携 ZIP |
| [构建 Android](#android) | Linux、JDK、SDK、AAR 和自有签名 | 一个通用 APK 和四个架构 APK |

## 网站与浏览器测试

根目录通过 npm workspaces 引入 [CNKD-Web](../CNKD-Web/package.json)。仅构建网站时运行前两条命令即可。后三条分别使用 Playwright 检查网站交互和布局、下载推荐及客户端线路切换。

```sh
npm ci
npm run build
npm test
npm run test:devices
npm run test:switch
```

Windows 默认使用已安装的 Edge。若找不到浏览器，或在 Linux、macOS 运行，请先设置 `BROWSER_PATH`。可直接填写本机 Chromium 可执行文件路径，或在安装 npm 依赖后执行下面对应平台的命令，让测试使用 Playwright 的 Chromium。

**PowerShell**

```powershell
npx playwright install chromium
$env:BROWSER_PATH = node -p "require('playwright').chromium.executablePath()"
```

**Bash**

```sh
npx playwright install chromium
export BROWSER_PATH="$(node -p "require('playwright').chromium.executablePath()")"
```

主页、会员页和后台由同一个构建器生成。网页中的内容指纹来自资源文件的实际字节，`.gitattributes` 对原有国旗样式表保留原始换行。重新制作城市景观的方法见[景观素材说明](../CNKD-Web/LANDSCAPES.md)。

## Python 环境

离线演示与账号服务测试共用一套依赖。使用 Python 3.11 或 3.12，在仓库根目录执行 `python -m venv .venv`。PowerShell 运行 `.\.venv\Scripts\Activate.ps1` 激活环境，Bash 运行 `source .venv/bin/activate`。系统仅提供 `python3` 时可用它创建环境。

```sh
python -m pip install -r CNKD-Connect/identity/requirements.txt
```

如 Windows 控制台遇到中文编码错误，在当前 PowerShell 会话中设置 `$env:PYTHONUTF8 = '1'`。测试脚本使用 Python 断言，请保留断言检查。

## 离线演示

先完成[网站构建](#网站与浏览器测试)和 [Python 环境配置](#python-环境)，再运行以下命令。最后一行使用浏览器检查生成的演示页面。

```sh
python -B CNKD-Connect/qa/make_preview.py
python -B CNKD-Connect/qa/review.py
npm run test:profiles
npm run test:preview
```

仓库根目录会生成 `青阳客户端交互预览.html`、`CNKD-青阳网络代理-会员演示.html` 和 `CNKD-青阳网络代理-运营后台演示.html`。演示使用本地虚构账号。无需生产登录、正式配对码或线上数据库。

## 账号服务测试

准备好 [Python 环境](#python-环境)即可运行。下列检查分别覆盖服务端单元测试、首次开通、三地节点与双设备计量、跨进程重启后的登录续期与退出。

```sh
python -B -m unittest discover -s CNKD-Connect/identity -p "test_*.py"
python -B CNKD-Connect/qa/first_run.py
python -B CNKD-Connect/qa/three_sites.py
python -B CNKD-Connect/qa/login_restart.py
```

这些测试使用临时目录和模拟的一证通行响应。管理端真实授权要求提供者返回已验证的完整邮箱，服务端将其与部署环境中的管理员配置精确比对。

还可在网站构建完成后运行 `node CNKD-Connect/qa/ops.cjs`。它会启动本地 Python 测试进程，验证审批、套餐、兑换、核款和审计页面。若 Node 调用的 Python 与当前环境不一致，可在 PowerShell 中设置 `$env:PYTHON_BIN = (Get-Command python).Source`，在 Bash 中设置 `export PYTHON_BIN="$(command -v python)"`。

## Windows x64

使用 Windows 10 或 11、.NET Framework 4.8、WebView2 Runtime、PowerShell 7.4 及以上和 Python。脚本从 NuGet 及上游发布页取得固定依赖并核对 SHA-256。请使用独立缓存目录。

```powershell
$cache = Join-Path $env:LOCALAPPDATA 'CNKD-VPN-build-cache'
./CNKD-Connect/windows/fetch.ps1 -Cache $cache
./CNKD-Connect/windows/build.ps1 -Cache $cache
New-Item -ItemType Directory -Force -Path CNKD-Connect/build/release078
python -B CNKD-Connect/package074.py $cache release078
```

程序目录位于 `CNKD-Connect/build/Windows-x64/`，便携包位于 `CNKD-Connect/build/release078/windows.zip`。当前打包入口为 `package074.py`。旧版 `package.py`、`qa/check-local.cjs` 和 `qa/check-package.ps1` 依赖早期内部交付件，保留作历史参考。

## Android

构建脚本面向 Linux、JDK 17 或 21、Android 35 SDK 及 Python。最低 Android API 为 29。按如下目录提供构建工具、[AndroidLibXrayLite v26.12.22](https://github.com/2dust/AndroidLibXrayLite/releases/tag/v26.12.22) 和自有签名材料。工具目录名按当前脚本约定填写。

```text
$SDK/
  android-15/{aapt,d8,zipalign,apksigner}
  android-35/android.jar
  libv2ray.aar
  libv2ray/classes.jar
  libv2ray/jni/<ABI>/libgojni.so
  AndroidLibXrayLite-LICENSE.txt
  Xray-core-LICENSE.txt
  private/qy-internal.p12
  private/password
```

解压同一份已核验的 AAR 到 `libv2ray/`。签名目录放在仓库外，限制读取权限。先将 `SDK` 指向所准备的目录。脚本会创建最终输出目录，要求父目录存在且目标目录尚不存在。重复构建时使用新的目录名。

```sh
mkdir -p CNKD-Connect/build
python3 -B CNKD-Connect/android/build.py "$SDK" "$PWD/CNKD-Connect/build/android-078"
```

脚本检查依赖摘要，编译、对齐、签名后验证 `universal.apk` 和 `arm64-v8a`、`armeabi-v7a`、`x86_64`、`x86` 四种架构包。自签名版本无法覆盖已安装的官方签名包。若只需检查响应读取逻辑，使用 JDK 即可。

```sh
mkdir -p CNKD-Connect/build/wire-test
javac --release 8 -encoding UTF-8 -d CNKD-Connect/build/wire-test CNKD-Connect/android/DeviceWire.java CNKD-Connect/qa/DeviceWireCheck.java
java -cp CNKD-Connect/build/wire-test fun.cnkd.qingyang.DeviceWireCheck
```

## 私有配置边界

独立部署前请对照[系统架构](ARCHITECTURE.md)核对服务域名、数据目录、签名材料和节点映射。根目录没有可直接用于生产的一键部署配置。

| 位置 | 独立部署需要准备的内容 |
| --- | --- |
| `CNKD-Web/ops`、两端客户端与 API | 替换站点及一证通行域名，检查回调、Origin、受信导航和 TLS。保留主机名与证书验证。 |
| `android/Device.java`、`windows/Device.cs` | 设备验证使用的 IPv4 源站示例地址为 `192.0.2.101`。 |
| `android/Main.java`、`windows/Client.cs`、`edge/agent.py` | 核对线路编号与示例地址 `192.0.2.101` 至 `192.0.2.103` 的映射、管理地址与出口限制。 |
| `identity/server.py` | 通过受保护的服务配置提供 `CNKD_CONNECT_ID`，按应用类型设置 `CNKD_OAUTH_SECRET`。`CNKD_STATE` 默认指向 `/var/lib/cnkd-connect`。 |
| `identity/portal.py`、`identity/logins.py` | 在服务目录外管理管理员邮箱和独立存储密钥。默认读取 `/etc/cnkd-connect/admin-email`、`/etc/cnkd-connect/login.key` 和状态目录里的 `storage.key`。两把 Fernet 密钥需独立生成并安全备份。 |
| `edge/` | `site.json` 按节点单独配置，放在 `/etc/cnkd-edge/`。服务使用 Xray-core v26.12.22 和仓库内的配额扩展。 |
| 更新发布 | Windows CNG 私钥与 Android 应用签名材料分开管理。使用自有更新签名时，同步替换 `windows/Sign-Release.ps1`、`windows/Release.cs`、`android/Updater.java` 和 `identity/releases.py` 中的验签公钥。 |

一证通行应用应登记站点 HTTPS 地址下的 `/auth/cnkd/callback`，使用 S256 PKCE，授权范围为 `profile.basic`、`profile.status`、`email.address`、`email.verified`。[账号服务](../CNKD-Connect/identity/server.py)依赖提供方的用户状态和已验证邮箱字段。若更换身份服务，还需适配其接口路径、响应结构与续期逻辑。

账号服务参考 [systemd 配置](../CNKD-Connect/identity/cnkd-connect.service) 和 [Nginx 示例](../CNKD-Web/ops/vpn.conf)。使用自定义状态目录时，[登录模块](../CNKD-Connect/identity/logins.py)会从该目录读取 `login.key`。当前节点就绪通知与短期配对使用进程内状态，运行时保持单个 Gunicorn worker 和多线程。设备验证请求依赖真实来源地址，不要直接信任客户端自报的地址。

节点侧的 [patch.py](../CNKD-Connect/edge/patch.py) 针对上游 Xray-core v26.12.22 的干净源码目录。补丁在该目录运行，并写入 `app/dispatcher/`。更新分发的 [stage_delivery.py](../CNKD-Connect/identity/stage_delivery.py) 调用部署目录中的 [stage_release.py](../CNKD-Connect/qa/stage_release.py)。完整包、分块计划、签名材料和用户状态均应保留在公开网站目录之外。
