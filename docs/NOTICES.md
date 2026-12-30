# 素材与第三方组件

[返回首页](../README.md) · [构建与验证](BUILD.md) · [参与协作](../CONTRIBUTING.md)

本仓库公开 CNKD 青阳网络代理的源码。项目尚未为自有代码统一指定开源许可证。已有明确授权的组件及素材继续遵循各自条款。CNKD 名称和标识归原权利人所有。

| 内容 | 来源与说明 |
| --- | --- |
| 城市景观 | [原图、作者、修改方式与改编图层许可](../CNKD-Web/LANDSCAPES.md)。首尔和美国摄影改编图层采用 CC BY-SA 4.0。截图使用同一组素材。 |
| 界面图标与旗帜 | [Lucide 许可](../CNKD-Web/src/LUCIDE-LICENSE.txt) 和 [flag-icons 7.3.2 的 MIT 声明](../CNKD-Web/src/flags.css) |
| 首包检测图标 | [各应用的官方图标来源](../CNKD-Web/SERVICE-ICONS.md)。图标用于识别目标服务，商标归各权利人所有。 |
| Windows | [Mihomo v1.19.36](https://github.com/MetaCubeX/mihomo/tree/v1.19.36) 为独立进程，采用 GPL-3.0。打包脚本同时包含对应源码归档。WebView2 与 YamlDotNet 的版本、许可及通知见[Windows 使用说明](../CNKD-Connect/windows/使用说明.txt)。 |
| Android | [AndroidLibXrayLite v26.12.22](https://github.com/2dust/AndroidLibXrayLite/tree/v26.12.22) 采用 LGPL-3.0。依赖版本及重新链接说明见 [Android NOTICE](../CNKD-Connect/android/NOTICE.txt)。 |
| 节点 | [Xray-core v26.12.22](https://github.com/XTLS/Xray-core/tree/v26.12.22) 采用 [MPL-2.0](https://www.mozilla.org/MPL/2.0/)。配额扩展见 [edge](../CNKD-Connect/edge)。 |
| 网络数据 | 分流地址表基于 [APNIC delegated 数据](https://ftp.apnic.net/stats/apnic/)。生成过程见 [prepare_routes.py](../CNKD-Connect/qa/prepare_routes.py)。地址分配记录不能保证实际地理位置。 |
| 第三方下载目录 | [FlClash 0.9.7](https://github.com/concord-net/FlClash/releases/tag/v0.9.7) 的来源及摘要见 [releases.json](../CNKD-Web/src/releases.json)。仓库仅保留目录及核验脚本。 |
