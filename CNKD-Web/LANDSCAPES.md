# 青阳的三地景观

[画廊生成脚本](tools/gallery.cjs)　[线上署名](https://vpn.cnkd.fun/privacy/)

首页两处演示、在线体验、客户端登录与连接卡片共用三组景观。登录页切换地区仅改变插画。登录后的连接卡片按当前线路显示，未识别的地区隐藏插画。实际线路和用量由原业务服务提供。图中场景为地区代表性景观，不能用于推断机房位置。首尔画面组合了汉江与乐天世界塔等多个视角。

## 摄影图层的来源与许可

以下作品均来自 Wikimedia Commons。图像经裁切、手工蒙版、柔化、分层调色和合成后输出日夜两个版本。页面另有山脊、云、光晕、灯光、鸟群及船只等 SVG 元素。照片及摄影改编图层的许可仅涉及相应素材。

| 源文件 | 原图及作者 | 原图许可 | 改编图层 |
| --- | --- | --- | --- |
| [full86.jpg](https://upload.wikimedia.org/wikipedia/commons/thumb/7/75/Hong_Kong_at_night.jpg/1920px-Hong_Kong_at_night.jpg) | [Hong Kong at night](https://commons.wikimedia.org/wiki/File:Hong_Kong_at_night.jpg)，Temppic at English Wikipedia | 公有领域 | hk-day、hk-night |
| [full265.jpg](https://upload.wikimedia.org/wikipedia/commons/thumb/4/40/Seoul_at_night_%28cropped%29.jpg/1920px-Seoul_at_night_%28cropped%29.jpg) | [Seoul at night (cropped)](https://commons.wikimedia.org/wiki/File:Seoul_at_night_(cropped).jpg)，travel oriented | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | kr-day、kr-night |
| [full263.jpg](https://upload.wikimedia.org/wikipedia/commons/thumb/4/49/Lotte_World_day_view_2.jpg/1920px-Lotte_World_day_view_2.jpg) | [Lotte World day view 2](https://commons.wikimedia.org/wiki/File:Lotte_World_day_view_2.jpg)，kallerna | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | kr-day、kr-night |
| [full198.jpg](https://upload.wikimedia.org/wikipedia/commons/thumb/b/bf/Golden_Gate_Bridge_as_seen_from_Battery_East.jpg/1920px-Golden_Gate_Bridge_as_seen_from_Battery_East.jpg) | [Golden Gate Bridge as seen from Battery East](https://commons.wikimedia.org/wiki/File:Golden_Gate_Bridge_as_seen_from_Battery_East.jpg)，© Frank Schulenburg / CC BY-SA 4.0 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | us-day、us-night |

首尔与美国的 WebP 摄影改编图层按照 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 共享。再次使用相应素材时应保留作者、出处、许可和更改说明。保留署名页与离线画廊的出处说明。

## 在本地复现

构建网站时直接复用 src/media 中的六个 1200 × 510 WebP。它们由 build.cjs 加入内容指纹，在线与离线的路径分别生成。网站运行时不请求外部图床。站点构建无需安装图片处理依赖。

仅在重新生成照片图层时，将表格中的四个 1920 像素宽的原图放在工程外的同一目录，以表格第一列命名。图像处理需 Python 3、NumPy 与 Pillow（支持 WebP）。在 CNKD-Web 目录执行以下命令，替换示例原图目录。

```powershell
python -B tools/landscapes.py "D:/Photos"
node build.cjs
node tools/gallery.cjs
node ../CNKD-Connect/qa/landscape.cjs
node ../CNKD-Connect/qa/meter-ui.cjs
node qa.cjs
node qa.cjs --offline
```

动效与昼夜配色位于 src/scenes.css，合成逻辑位于 src/harbour.cjs。浏览器测试使用 Playwright 和 Edge，可通过 BROWSER_PATH 指定浏览器路径。验证时覆盖减少动效、画面离屏、模拟断开、三地切换、直连恢复、在线登录页和窄屏宽度。客户端接口测试使用虚构会员和模拟原生桥。
