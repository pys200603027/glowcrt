# 测试指南

[English](../TESTING.md) · **简体中文**

在仓库根目录操作。按[环境准备](../../README.zh-CN.md#从源码构建)在新检出的源码中运行 `npm ci --ignore-scripts`。使用可丢弃的本地浏览器配置，保护已有设置和个人媒体。

| 改动类型 | 检查与证据 |
|---|---|
| 所有贡献 | `npm run verify` 构建五个目标，检查国际化、语法、权限、声明、格式、代码规范及契约。记录失败和跳过的项目。 |
| 模块或依赖 | 联网运行 `npm audit --include=dev --audit-level=moderate` 检查依赖。构建后运行 `npm run check:architecture` 检查源码登记与职责边界。增加业务约束时在[契约测试](../../tests/contracts.mjs)中补充行为测试。 |
| 国际化 | 通过 `npm run check:localization` 定向检查语言资源。分别用四种界面语言模式验证受影响的消息。 |
| 界面或播放消息 | 验证后运行 `npm run test:browser` 和 `npm run test:structure`。检查受影响的交互，可见变化需提供脱敏截图。 |
| 打包或资源 | 运行 `npm run pack:local`，核对两份压缩包、`dist/SHA256SUMS`、资源来源及[文件清单](../../scripts/files.txt)。验证可复现性时在新目录解压源码包并重建。 |

除标准验证外，仅补充相关本地检查。使用浏览器测试时，将 `RETROCRT_CHROME_BIN` 设为 Chrome for Testing 可执行文件路径，或按[工程指南](ARCHITECTURE.md)安装 Chromium。测试会拦截播放页请求并使用[本地测试片](../../tests/chart.webm)，不能据此判断真实站点、观看舒适度或长期稳定性。[CI 工作流](../../.github/workflows/check.yml)也执行浏览器和打包检查。发布单独进行。

调整布局时，将同一组[交互检查](../../tests/browser.mjs)分别用于正常构建和[改动了布局的副本](../../tests/structure.mjs)。先将列表向下滚动一段距离。输入新搜索词应回到顶部。打开设置再返回，应保留原滚动位置，焦点回到入口按钮。

## 冷启动与跳转

常规浏览器测试先恢复开启外框、关闭滤镜的状态，载入暂停的测试片并跳转到 0.5 秒。检查输出画布是否仍可见以及是否产生渲染错误。视频就绪时可能还没有解码出首帧。首次上传子图像前按视频宽高分配纹理的第零层，尺寸变化时同样处理。

## 定位观看方案超时

每个命令使用独立的扩展端口。测试先等待初始状态，最多 4.5 秒，再独立等待匹配的回复，最多 4.5 秒。应用方案需等待[首帧呈现](decisions/0007-first-frame.md)，沿用滤镜切换的 9 秒上限。日志分别记录每项方案操作的两段耗时。断线立即失败，测试不会自动重发写入请求。

## 验证检查规则本身

在临时副本中新增 `src/example-view.ts`，构建后运行 `npm run check:architecture`。未登记的文件应触发失败。将模块名登记一次到 `view`，按顺序加入目标编译列表，并在 `scripts/files.txt` 登记路径。此时空模块应能通过。再加入 `void globalThis.localStorage`，视图依赖检查应失败。完成后清理临时副本。

例外也需要代码评审。不要为掩盖失败而修改预期结果。若确需改变架构，请记录理由，更新相关规则，并各举一个合规和违规用例验证。

文档修改请运行 `npm run check:docs`。遵循[文档配对规则](INTERNATIONALIZATION.md#文档)并检查渲染后的 Markdown。
