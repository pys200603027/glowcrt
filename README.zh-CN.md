# GlowCRT

[English](README.md) · **简体中文**

**给 B 站播放器装一台老电视。**

[安装](#安装) · [升级](#校验与升级) · [构建](#从源码构建) · [隐私](PRIVACY.md#简体中文) · [贡献](CONTRIBUTING.zh-CN.md) · [GPL v3](LICENSE)

![日落时分的海岸列车，深色电视机身两侧带扬声器](docs/preview.jpg)

*GlowCRT v0.12.0 桌面 Chrome 实机截图，使用原创 4:3 测试片。*

GlowCRT 适用于 Google Chrome™，可为 B 站视频实时绘制 CRT 滤镜和电视外框。看老剧时，让电视机身填满画面两侧的留白。看录屏时，分屏对比滤镜和原画，检查小字是否清楚。

| 观看内容 | 推荐滤镜 | 画面特点 |
|---|---|---|
| 手绘动画、老电视剧 | 经典电视 | 暖色、轻微弧面与柔和辉光 |
| 像素游戏、录屏和小字 | 专业彩监 | 平直孔栅和清晰轮廓 |
| 希望保留更多原画 | 经典扫描线 | 只叠加横向行纹 |

## 安装

请使用启用 WebGL2 的桌面 Chrome 114 或更高版本。初次体验建议使用独立浏览器配置。

| 文件 | 用途 |
|---|---|
| `GlowCRT-v0.12.0.zip` | 已构建的扩展，直接解压安装 |
| `GlowCRT-v0.12.0-source.zip` | 对应源码，含构建说明 |
| `SHA256SUMS` | 核对同一版本的两份 ZIP |

1. 在 GitHub 的 **Releases → v0.12.0 → Assets** 中查找扩展 ZIP。若该版本尚未发布，或拿到的是 GitHub 自动生成的 Source code，请[从源码构建](#从源码构建)。将解压的扩展或构建出的 `extension/` 保存在固定目录，确认目录第一层有 `manifest.json` 和 `content.js`。
2. 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择上一步的目录。
3. 刷新 B 站投稿、番剧或影视播放页。点击播放控制栏中的 GlowCRT，打开「总开关」，点「对比」查看变化。也可以从 Chrome 工具栏弹窗选择滤镜。

## 校验与升级

GlowCRT 原名 RetroCRT。更换加载目录可能产生新的扩展 ID。切换前请先从旧版导出完整备份，停用并保留旧版，确认恢复成功后再决定是否移除。

在同一目录放好三份文件。macOS 用 `shasum -a 256 -c SHA256SUMS`，Linux 用 `sha256sum -c SHA256SUMS`，Windows PowerShell 用 `Get-FileHash *.zip -Algorithm SHA256` 对照清单。若有差异请停止安装。

升级前保存调校，在设置中心做完整备份并妥善保管。保留原浏览器配置和扩展目录路径，在其他位置留存旧版副本，用新版完整替换原目录内容，在 `chrome://extensions` 点击「重新加载」，再刷新视频页。卸载会清除扩展本地数据。若需回退，用相同路径放回旧版并重新加载。

## 观看与调节

<details>
<summary>查看 Chrome 工具栏弹窗的浅色和深色实机截图</summary>

[<img src="docs/popup-light.png" width="48%" alt="浅色模式，英文界面">](docs/popup-light.png)
[<img src="docs/popup-dark.png" width="48%" alt="深色模式，简体中文界面">](docs/popup-dark.png)

</details>

- 在工具栏弹窗中，用当前滤镜名称两侧的箭头切换滤镜。点击卡片标题行的任意位置即可打开「滤镜设置」或「外框设置」，关闭效果后仍可进入设置。
- 在电视菜单点击行名开关效果，用箭头切换选项。开启「滤镜外框联动」后，两者可以同时开关。关闭联动即可独立控制。「总开关」可暂停并恢复当前组合。
- 打开「滤镜库」搜索、收藏滤镜和管理方案。在「画面调节」中调整滤镜并另存自定义预设。按 Esc 逐级返回。
- 「自适应」利用播放器已有的留白。「沉浸」等比缩小视频，为四边机身留出空间。视频内部已有的黑边会保留。外框设置可调节反射、台标、雪花和全屏时钟。

支持 `www.bilibili.com` 的 `/video/*` 与 `/bangumi/play/*`。扩展不提供片源，也不改变观看权限。受保护的画面可能无法应用效果。如有闪烁或不适，请关闭效果。只导入来源可信且有权使用的本地资源。

## 从源码构建

准备 Node.js 24（推荐）或 22.13 及以上的 22.x、npm 和 Python 3.10+。可用 `PYTHON` 指定解释器。在含 `package.json` 的目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run verify
npm run pack:local
```

首次安装需要访问 npm 仓库或缓存锁文件中的全部依赖。构建不下载滤镜。在 Chrome 中加载 `extension/` 即可。打包会将扩展 ZIP、对应源码 ZIP 和校验值写入本地 `dist/`，不执行上传。

## 参与开发

先读[开发指令](AGENTS.md)、[编码规范](CODING-STANDARDS.zh-CN.md)、[工程指南](docs/zh-CN/ARCHITECTURE.md)、[架构决策](docs/zh-CN/decisions/README.md)和[验证指南](docs/zh-CN/TESTING.md)。如果编程工具没有自动加载指令，请在修改前明确要求它读取 `AGENTS.md`。

界面支持简体、繁体、英文和双语，扩展描述及快捷键名称跟随 Chrome 语言。运行 `npm run check:localization` 检查界面语言资源，运行 `npm run check:docs` 检查文档链接和中英文配对。详见[国际化指南](docs/zh-CN/INTERNATIONALIZATION.md)。

[源码与资源说明](docs/zh-CN/SOURCE.md) · [变更记录](CHANGELOG.md) · [安全问题反馈](SECURITY.md#简体中文) · [名称与标识](docs/BRAND.md#简体中文)

本项目独立开发，与哔哩哔哩及设备厂商无隶属关系。项目采用 [GPL-3.0-only](LICENSE)，按现状提供，无担保。导入资源保留各自许可。

Google Chrome 是 Google LLC 的商标。
