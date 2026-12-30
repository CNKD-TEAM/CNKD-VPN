# 构建与验证

下列命令默认从仓库根目录执行。仓库可独立构建网站和本地演示。运行真实客户端连接需要私有配置和账号服务。测试环境请与正式签名、正式客户端的用户数据目录分开。

## 网站与浏览器测试

使用 Node.js 22 或更高版本。根目录通过 npm workspaces 引入 [CNKD-Web](../CNKD-Web/package.json)，浏览器测试使用 Playwright。Windows 上多数界面测试默认使用已安装的 Edge，其他环境可将 `BROWSER_PATH` 设置为 Chromium 可执行文件路径。

```sh
npm install
npm run build
npm test
npm run test:devices
npm run test:switch
```

主页、会员页和后台由同一个构建器生成。网页中的内容指纹来自资源文件的实际字节，`.gitattributes` 对原有国旗样式表保留原始换行。重新制作城市景观的方法见[景观素材说明](../CNKD-Web/LANDSCAPES.md)。

## 离线演示

使用 Python 3.11 或 3.12。建议在虚拟环境中安装依赖。Windows 控制台如需指定 UTF-8，可设置 `$env:PYTHONUTF8='1'`。先完成网站构建，再运行以下命令。

```sh
python -m pip install -r CNKD-Connect/identity/requirements.txt
python -B CNKD-Connect/qa/make_preview.py
python -B CNKD-Connect/qa/review.py
npm run test:preview
```

仓库根目录会生成 `青阳客户端交互预览.html`、`CNKD-青阳网络代理-会员演示.html` 和 `CNKD-青阳网络代理-运营后台演示.html`。演示使用本地虚构账号。无需生产登录、正式配对码或线上数据库。

## 账号服务测试

```sh
python -B -m unittest discover -s CNKD-Connect/identity -p "test_*.py"
python -B CNKD-Connect/qa/first_run.py
python -B CNKD-Connect/qa/three_sites.py
python -B CNKD-Connect/qa/login_restart.py
```

这些测试使用临时目录和模拟的一证通行响应。管理端真实授权要求提供者返回已验证的完整邮箱，服务端将其与部署环境中的管理员配置精确比对。

## Windows x64

使用 Windows 10 或 11、.NET Framework 4.8、WebView2 Runtime、PowerShell 7.4 及以上和 Python。脚本从 NuGet 及上游发布页取得固定依赖并核对 SHA-256。请使用独立缓存目录。

```powershell
$cache = Join-Path $env:LOCALAPPDATA 'CNKD-VPN-build-cache'
./CNKD-Connect/windows/fetch.ps1 -Cache $cache
./CNKD-Connect/windows/build.ps1 -Cache $cache
New-Item -ItemType Directory -Force -Path CNKD-Connect/build/release077
python -B CNKD-Connect/package074.py $cache release077
```

程序目录位于 `CNKD-Connect/build/Windows-x64/`，便携包位于 `CNKD-Connect/build/release077/windows.zip`。当前打包入口为 `package074.py`。旧版 `package.py`、`qa/check-local.cjs` 和 `qa/check-package.ps1` 依赖早期内部交付件，保留作历史参考。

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

解压同一份已核验的 AAR 到 `libv2ray/`。签名目录放在仓库外，限制读取权限。先将 `SDK` 指向所准备的目录，并选用尚不存在的输出路径。

```sh
python3 -B CNKD-Connect/android/build.py "$SDK" "$PWD/CNKD-Connect/build/android-077"
```

脚本检查依赖摘要，编译、对齐、签名后验证通用包及四种架构包。自签名版本无法覆盖已安装的官方签名包。若只需检查响应读取逻辑，使用 JDK 即可。

```sh
mkdir -p CNKD-Connect/build/wire-test
javac --release 8 -encoding UTF-8 -d CNKD-Connect/build/wire-test CNKD-Connect/android/DeviceWire.java CNKD-Connect/qa/DeviceWireCheck.java
java -cp CNKD-Connect/build/wire-test fun.cnkd.qingyang.DeviceWireCheck
```

## 私有配置边界

| 位置 | 独立部署需要准备的内容 |
| --- | --- |
| `CNKD-Web/ops`、两端客户端与 API | 替换站点及一证通行域名，检查回调、Origin、受信导航和 TLS。保留主机名与证书验证。 |
| `android/Device.java`、`windows/Device.cs` | 设备验证使用的 IPv4 源站示例地址为 `192.0.2.101`。 |
| `android/Main.java`、`windows/Client.cs`、`edge/agent.py` | 核对线路编号与示例地址 `192.0.2.101` 至 `192.0.2.103` 的映射、管理地址与出口限制。 |
| `identity/server.py` | 通过受保护的服务配置提供 `CNKD_CONNECT_ID`，按应用类型设置 `CNKD_OAUTH_SECRET`。默认状态目录为 `/var/lib/cnkd-connect`。 |
| `identity/portal.py`、`identity/logins.py` | 在服务目录外管理管理员邮箱和独立存储密钥。默认读取 `/etc/cnkd-connect/admin-email`、`/etc/cnkd-connect/login.key` 和状态目录里的 `storage.key`。两把 Fernet 密钥需独立生成并安全备份。 |
| `edge/` | `site.json` 按节点单独配置，放在 `/etc/cnkd-edge/`。服务使用 Xray-core v26.12.22 和仓库内的配额扩展。 |
| 更新发布 | Windows CNG 私钥与 Android 应用签名材料分开管理。使用自有更新签名时，同步替换 `windows/Sign-Release.ps1`、`windows/Release.cs`、`android/Updater.java` 和 `identity/releases.py` 中的验签公钥。 |

账号服务参考 [systemd 配置](../CNKD-Connect/identity/cnkd-connect.service) 和 [Nginx 示例](../CNKD-Web/ops/vpn.conf)。当前节点就绪通知与短期配对使用进程内状态，运行时保持单个 Gunicorn worker 和多线程。设备验证请求依赖真实来源地址，不要直接信任客户端自报的地址。

节点侧的 [patch.py](../CNKD-Connect/edge/patch.py) 针对上游 Xray-core v26.12.22 的干净源码目录。补丁在该目录运行，并写入 `app/dispatcher/`。更新分发的 [stage_delivery.py](../CNKD-Connect/identity/stage_delivery.py) 调用部署目录中的 [stage_release.py](../CNKD-Connect/qa/stage_release.py)。完整包、分块计划、签名材料和用户状态均应保留在公开网站目录之外。
