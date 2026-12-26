# 第三方组件与素材说明

## MediaPipe

真人捏脸使用 Google LLC 和 MediaPipe 作者提供的 [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.21 及 [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) float16 第 1 版。仅使用系统字体，无需下载字体文件。

- SDK 采用 Apache License 2.0。完整条款和上游第三方声明见 [LICENSE.txt](vendor/mediapipe/LICENSE.txt)。
- [NOTICE.txt](vendor/mediapipe/NOTICE.txt) 记录了 npm 包、三个 SDK 文件及 [Google 托管的模型包](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) 的来源与 SHA-256。
- 官方模型卡列出了各组件的许可、适用场景与局限。详见 [BlazeFace](https://storage.googleapis.com/mediapipe-assets/MediaPipe%20BlazeFace%20Model%20Card%20%28Short%20Range%29.pdf)、[FaceMesh V2](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf) 和 [Blendshape V2](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Blendshape%20V2.pdf)。

项目的 `vendor/mediapipe/face-model.js` 加载器将 SDK、WebAssembly 和模型以 Base64 嵌入，WebAssembly 另经过无损 gzip 压缩。构建脚本重命名加载器入口，将声明和许可一并写入游戏。运行 `python tools/check_release.py dist` 可对离线成品中的四个文件逐个解码并比对上游摘要。

## 人像和项目代码

`assets/sheets/` 收录从项目 V3.0 延续的 109 张角色图集，覆盖 308 位角色。图集沿用原项目编号，保留了空号。`portraits/` 收录 6 组共 180 张重塑底片。两处均只使用项目自带的 WebP 资源，测试也使用内置角色。

这些美术文件没有随附逐张独立的开源许可。仓库的代码许可不涵盖人像素材。如需单独提取、另行分发或用于其他作品，请先向相应权利人确认授权范围。

`vendor/renderer/core/portraits.js` 摘自本项目 V2.8 的几何变形与渲染实现，沿用项目代码许可。历史页面、角色表和游戏流程没有随渲染片段引入。

## 开发工具

[Playwright for Python](https://github.com/microsoft/playwright-python) 和 Chromium 用于自动化测试。构建游戏只用 Python 标准库，离线 HTML 和 ZIP 均不包含这些测试工具。
