<div align="center">

# 正脸挺好的

**V3.28 · 智能精塑版**

在两张人像间找出细微差异，或试着只改五官和发型，把同一张脸捏出不同的气质。

[全屏捏脸](https://geekforgeai.github.io/zhenglian-face-studio/?edit=full&v=328)　·　[开始找茬](https://geekforgeai.github.io/zhenglian-face-studio/)　·　[下载离线版](https://github.com/geekforgeai/zhenglian-face-studio/releases/latest)　·　[版本记录](CHANGELOG.md)

[![构建与回归测试](https://github.com/geekforgeai/zhenglian-face-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/geekforgeai/zhenglian-face-studio/actions/workflows/ci.yml)
[![代码许可](https://img.shields.io/badge/code-PolyForm_Noncommercial_1.0.0-783244)](LICENSE)

<img src="docs/game.jpg" width="23%" alt="双图找茬">
<img src="docs/sculpt.jpg" width="23%" alt="全屏捏脸">
<img src="docs/groups.jpg" width="23%" alt="二十组参数">
<img src="docs/close-up.jpg" width="23%" alt="眼睛微调">

</div>

## 🌐 About (English)

**Zhenglian Face Studio** is a browser-based portrait sculpting & spot-the-difference game featuring 308 characters. Sculpt faces with 60 fine-grained parameters across 20 groups, or play endless spot-the-difference challenges — fully offline, no server, no sign-up. Built with JavaScript, Canvas/WebGL and MediaPipe face landmarks.

- ▶ Play online or download the offline build from the links above
- 🛠️ Build: Python 3.12, standard library only — see the build section below
- 📄 Code: PolyForm Noncommercial 1.0.0 (see LICENSE); character artwork is not covered by the code license

## 先玩一局

用手机扫码打开全屏编辑器，或下载 Release 中的 ZIP，解压后用浏览器打开 HTML。离线版已包含全部人像和定位模型，首次打开也不依赖网络。

<img src="docs/play.png" width="146" alt="扫码直达全屏捏脸" align="right">

- **自由捏脸**　308 位人物，20 组 60 项。单指推拉，全屏双指平移或缩放。点顶部部位名选组，拖动白色短柄移动滑块，轻点短柄恢复自动避让。
- **无尽找茬**　先比对眼角、唇形和脸部轮廓。选错会消耗机会，还可切换单图、每日挑战和真假神颜。
- **神颜复刻与盲选守擂**　观察正侧脸、还原目标或挑战自己的选择。可在图鉴和作品集中继续创作。
- **真人体验**　选取自己有权使用的照片，在浏览器内定位和调整。网页版首次使用会按需下载模型。建议使用清晰、正面、单人的照片。

<br clear="right">

编辑器使用正侧两张照片及校准网格。视角可以切换，不支持任意角度旋转。发型按可见发束调整，短寸、盘发、光头等会限制不适用的项目。设备、浏览器和站点不同，本地进度可能各自独立。清除站点数据前请导出重要作品。

**从旧试玩地址迁移**　先在原浏览器中打开旧站的「作品集」，点「导出备份」。再到 GitHub Pages 的「作品集」点「导入备份」，选中刚保存的 JSON。备份含收藏、试捏、作品、每日首轮、最高分和徽章。真人照片、当前连对和逐局明细不随备份迁移。

**遇到存储空间不足**　请先保留当前标签页。自由捏脸会尝试在本页暂存最近一次已松手的调整，最长保留 24 小时。腾出空间后再保存。如果是从作品打开的试捏，刷新后可以在同一标签页重新打开原作品继续。关闭标签页、清除站点数据或禁用会话存储可能导致暂存失效。

## 精调手势

| 想做什么 | 操作 |
| --- | --- |
| 微调一个参数 | 在滑轨上横拖，从当前值开始调整。纵向滑动不调数值。轻点远处的轨道快速调整，± 键每次一格。 |
| 保留两版效果 | 自由捏脸自动记录试捏。从作品或挑战进入编辑，点「保存」另存作品，不会替换同一人物的自由捏脸草稿。 |
| 撤销或重做 | 全屏打开「…」点左右弯箭头，普通视图在保存按钮旁。键盘可用 Ctrl / ⌘ + Z，按住 Shift 重做。新修改会清除后续重做记录。 |
| 看清眼尾 | 在眼睛、眼型或眉形组放大，空间不足时镜头聚焦一只眼。点「看右眼」或「看左眼」换边，双眼保持联动。 |
| 让开被挡住的部位 | 拖白色短柄移动面板，松手时会让开当前部位。空间紧张时短柄移到侧边。轻点短柄恢复自动位置。双指平移松手后保留取景。 |
| 调整头发 | 在刘海中央贴近发梢处上下拖动。选择发长时，必要时自动切到能看清发束的侧脸。 |
| 投票选原图 | 真假神颜关卡可以点照片或下方的 A、B 按钮，选完再找差异。猜错不扣找茬机会。 |
| 核对每日分数 | 今日计分保留每关首次得分，重试过关可继续，重练五关不会覆盖计分。 |

## 在本地构建

需要 Python 3.12，构建只用标准库。在仓库根目录运行以下命令。

```sh
python source/build.py --output-dir dist
python source/build_web.py
python tools/check_release.py dist --web
```

- `dist/*.html` 是完整游戏，`dist/*.zip` 内含同一个文件。
- `dist/web/` 是按需加载的静态站点。运行 `python -m http.server 8000 --bind 127.0.0.1 --directory dist/web`，打开 [找茬首页](http://127.0.0.1:8000/) 或 [全屏编辑器](http://127.0.0.1:8000/?edit=full)。
- 发布时只部署 `dist/web/` 的内容。无需数据库、第三方密钥或其他版本的源码。
- 推送到 `main` 后，游戏、编辑器和发型三组检查都通过才会部署到 GitHub Pages。其他分支和拉取请求仅运行测试。
- 发布与最新版本记录匹配的正式标签（如 `v3.28.0`）时，三组检查通过后，GitHub Actions 会将离线 HTML、ZIP、二维码和校验文件附到 Release。标签不会重复部署网页。

## 测试与参与

```sh
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python tools/smoke.py dist
python tools/check_gestures.py
python tools/check_touch_guard.py
python tools/check_precision_touch.py
python tools/check_warmup.py
python tools/check_framing.py
python tools/check_panel.py
python tools/check_mobile_layout.py
python tools/check_linkage.py
python tools/check_hair_ui.py
python tools/check_fringe.py
python tools/check_hair_mesh.py --all
python tools/check_hair_pixels.py --all
python tools/check_hair_pixels.py --software-canvas
python tools/check_challenges.py
python tools/check_interactions.py
python tools/check_storage.py
python tools/check_loading.py
```

[工程结构](docs/architecture.md) · [贡献指南](CONTRIBUTING.md) · [安全与隐私](SECURITY.md) · [报告问题](https://github.com/geekforgeai/zhenglian-face-studio/issues/new/choose)

## 许可边界

自有代码按 [PolyForm Noncommercial 1.0.0](LICENSE) 公开，允许许可范围内的非商业使用、修改和分发。商业用途需另获授权。仓库采用公开源码的协作方式，保留非商业限制。

人物图集、重塑底片及其截图不包含在代码许可中。MediaPipe 等组件遵循各自条款，详见[第三方组件与素材说明](THIRD_PARTY_NOTICES.md)。
