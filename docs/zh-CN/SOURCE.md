# 源码与资源

[English](../SOURCE.md) · **简体中文**

| 路径 | 内容 |
|---|---|
| `src/` | TypeScript 源码、本地存储、界面、WebGL2 渲染器、内嵌材质和屏显美术资源 |
| `extension/assets/presets/original/` | 经典电视和专业彩监，各含一份 GLSL 着色器及预设 |
| `extension/assets/brand/` | GlowCRT 日落和扫描线图标，16 px 单独提供简化版 SVG。macOS 可选用 `sh scripts/render-brand-icons.sh` 重新生成 |
| `extension/assets/dials/` | 三张 SVG 预设插图 |
| `extension/` | 扩展清单、HTML 和 CSS。TypeScript 编译产生五个 JavaScript 包。 |
| `scripts/` | 本地生成、资源清单、检查与打包脚本 |
| `docs/preview.jpg` | 使用原创海岸列车样片的扩展实机截图 |
| `docs/popup-light.png`、`docs/popup-dark.png` | 使用独立本地测试配置拍摄的工具栏弹窗截图 |

## 素材与构建输入

经典扫描线由代码实现。发行包不含 Libretro 滤镜、用户导入包、外部字体或影视片段。项目资源的适用范围见 [LICENSE](../../LICENSE) 和 [NOTICE](../../NOTICE)。构建依赖 TypeScript 5.9.3 采用 [Apache-2.0](https://github.com/microsoft/TypeScript/blob/v5.9.3/LICENSE.txt) 许可，未随包附带编译器。

着色器改动经评审后，在[资源清单](../../scripts/preset-assets.json)更新对应的 SHA-256。构建会重新生成参数元数据及备份范围。验证时对照固定种子的颗粒生成器核查纹理尺寸和解码后的 RGBA 字节。可单独运行 `python3 scripts/grain.py`，或加 `--print` 输出 base64 数据。

本地生成的 `tests/chart.webm` 测试片不含音轨，复现命令见[工程指南](ARCHITECTURE.md)。开发依赖由 `package-lock.json` 锁定。两个压缩包均不包含 `node_modules`、浏览器和 FFmpeg。扩展包不含测试与工作流。

## 美术来源

[频道与吉祥物](../../src/osd-art.ts)用内嵌 SVG 路径绘制。RCRT 沿用双横线，频道号取自播放器。“一腚三连”沿用项目手绘的金黄色短腿豹、回头动作、卷尾和手绘字。飘过效果的灵感来自老影碟片头，扩展未打包参考图。点赞、投币和星星只用于动画。机型和台标沿用原有存储键，显示名称由语言资源提供。

三张预设插图使用可编辑的 SVG。海滨列车封面来自项目自己用 Canvas 绘制的无声演示画面，在桌面 Chrome 中用扩展渲染后截图。封面和两张弹窗截图仅用于文档。发行包不需要影片或宣传工程。

## 分发

随构建产物提供完全对应的源码、声明及构建说明，不另收费用。按所选分发方式核对 [GPL 第 6 节](../../LICENSE)。
