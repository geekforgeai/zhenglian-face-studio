# 工程结构

浏览器端使用原生 JavaScript、CSS、Canvas 和 WebGL。Python 负责在构建时装配静态资源，不参与玩家的运行流程。

| 路径 | 维护内容 |
| --- | --- |
| `source/shell.html`、`app.js`、`router.js` | 页面骨架、状态与入口。默认进入找茬，`?edit=full` 直达全屏编辑器 |
| `source/editor.js`、`edit-protect.js` | 触点、临时草稿、撤销与操作取消 |
| `source/edit-zoom.js`、`edit-layout.js` | 相机取景、正侧角度、透明面板与安全区 |
| `source/engine.py`、`engine_adapter.js` | 组装几何内核，关联图集、网格和渲染器 |
| `source/hair.js`、`linkage.js` | 发型规则、局部位移与同组联动 |
| `source/spot.js`、`stages.js`、`copy.js`、`blind.js` | 找茬、关卡、复刻和盲选 |
| `source/photo*.js`、`photo.html`、`web-model.js` | 选图、浏览器内定位、调整与重塑。仅网页构建加入按需下载和重试代码 |
| `assets/sheets/`、`portraits/`、`vendor/` | 正侧面图集、重塑底片、几何内核及定位组件 |

## 关键约定

**角色数据**　`roster.json` 有 280 位常规人物，`archive.json` 有 28 位保留人物。共 308 位，分布在 109 张图集中。两张人像共享图集行，九个校准值对应行首尾、脸中心、眼睛、半眼距、鼻唇和侧面鼻尖。存档依赖原始 ID，不能按数组下标重排身份。

**几何和输入**　草稿只保留用户的参数刻度。渲染时由刻度生成姿态，再计算次级变化。皮肤和发型的附加影响在构造网格时预计算。挑战模式使用原有标定，不继承编辑器的额外变形。面板移动独立于相机，双指接管时先撤回尚未提交的操作。

**构建**　`source/build.py` 以清单顺序拼接样式和脚本，并嵌入人物、模型与许可。ZIP 固定文件时间和权限。随后 `source/build_web.py` 把 289 个 WebP 和定位模块拆成独立资源。两种发行形式共用同一套游戏逻辑。

**发布**　从干净工作树生成离线包和站点，运行回归测试。发布页附带完整 HTML、压缩包和摘要。更新二维码所在站点前先在本机检查入口、模型下载及资源响应。
