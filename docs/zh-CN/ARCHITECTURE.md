# GlowCRT 工程指南

[English](../ARCHITECTURE.md) · **简体中文**

## 从代码入口开始

[开发入口](../../AGENTS.md) · [编码规范](../../CODING-STANDARDS.zh-CN.md) · [架构决策](decisions/README.md) · [UI 规范](DESIGN-SYSTEM.md) · [国际化](INTERNATIONALIZATION.md) · [验证指南](TESTING.md)

- [content.ts](../../src/content.ts) 只负责创建组件、连接有类型约束的接口和启动标签页。依赖连接完成后才执行延迟读取的回调。见[播放器接口](../../src/player-contracts.ts)。
- [PlaybackStore](../../src/playback-store.ts) 保存当前选择 selectedPresetId 和目标 requestedPresetId。只有首帧成功才提交切换。快照中的 appliedPresetId 还要求真实输出正在显示。
- [播放器面板](../../src/player-panel.ts) 和[弹窗会话](../../src/popup-session.ts)共享操作与参数模型。[播放器消息入口](../../src/player-messages.ts)只接受扩展自身的请求，分发前校验会话。
- [弹窗入口](../../src/popup.ts)保存最新快照，让[首页控件](../../src/popup-view.ts)和[参数编辑器](../../src/popup-editor.ts)共用操作接口。[导航模块](../../src/popup-navigation.ts)负责切换页面、恢复焦点和滚动位置。[滤镜库](../../src/popup-library.ts)管理分类、搜索、收藏筛选和数量显示。[视图模型](../../src/popup-view-model.ts)计算列表数据，[卡片视图](../../src/popup-filter-view.ts)发出选择和收藏操作。
- [弹窗连接模块](../../src/popup-connection.ts)管理与播放标签页通信的端口并跟踪请求。[播放器消息桥](../../src/popup-bridge.ts)分发收到的命令并合并快照更新。

## 状态与依赖

采用原生 TypeScript、DOM 组件和单向数据流。每个播放标签页创建一个 PlaybackStore，Popup 只持有快照及自己的搜索、焦点等界面状态。菜单和调参页使用显式 ViewModel。视图发出动作，控制器检查会话和请求，再提交状态。没有双向绑定，也没有引入框架。

```text
Player / Popup → commands → PlaybackStore → view models → views / PopupBridge
                              ↕
                  Preferences + storage changes
Video events → frame driver → rendering coordinator → Renderer
```

- 状态同步提交，同一轮变更通过微任务合并通知。快照顶层冻结，集合按只读接口和替换约定使用。控制器用引用和 epoch 核对草稿。GPU 对象、帧计数和计时器留在运行时。
- 即时焦点与部分重绘仍显式触发。模块通过 TypeScript 结构类型、工厂参数和回调连接，沿用共享命名空间及单个 content.js。入口传入具体渲染器工厂、滤镜目录和持久化接口。命令无需创建 WebGL 或访问 Chrome API。
- 播放器和设置中心经 Preferences 持久化。外观偏好、导入包数据库及备份事务保留专门接口。各标签页共享持久化配置，当前播放和临时调校各自独立。

## 按调用路径阅读

| 路径 | 模块与职责 |
|---|---|
| 加载或重新进入播放页 | [player-page](../../src/player-page.ts) 管理页面监听和离开清理。[watch-context](../../src/watch-context.ts) 判断会话是否仍有效。[watch-startup](../../src/watch-startup.ts) 读取偏好、恢复观看。[player-media](../../src/player-media.ts) 负责视频节点更替 |
| 选择滤镜 | [filter-switching](../../src/filter-switching.ts) 协调未保存确认。[preset-selection](../../src/preset-selection.ts) 丢弃过期加载，管理待提交与当前预设，释放被替换的导入纹理 |
| 显示一帧 | [frame-loop](../../src/frame-loop.ts) 调度视频帧并检查可绘制条件。[frame-presenter](../../src/frame-presenter.ts) 绘制首帧、普通帧和纯外框，处理尺寸重试。[renderer-session](../../src/renderer-session.ts) 管理渲染器的激活、上下文丢失、恢复和销毁。[player-diagnostics](../../src/player-diagnostics.ts) 记录资源和错误上下文 |
| 编辑与保存 | [parameter-session](../../src/parameter-session.ts) 接收两端操作并检查预览结果。[scene-tuning](../../src/scene-tuning.ts) 处理窗口参数。[custom-presets](../../src/custom-presets.ts) 负责自定义预设。[profile-session](../../src/profile-session.ts) 协调观看方案 |
| 导入与收藏 | [player-catalog](../../src/player-catalog.ts) 适配现有注册表。[player-library](../../src/player-library.ts) 协调可用性、导航、失效回退及收藏写入 |
| 观看控制 | [comparison-controller](../../src/comparison-controller.ts) 管理对比，[television-controller](../../src/television-controller.ts) 应用电视设置，[player-display](../../src/player-display.ts) 对接屏显和布局，[playback-feedback](../../src/playback-feedback.ts) 生成播放反馈 |

## 修改从哪里开始

| 需求 | 入口 | 保持的边界 |
|---|---|---|
| 调整菜单排列、文案、焦点 | [src/tv-menu.ts](../../src/tv-menu.ts)、[src/player-menu-settings.ts](../../src/player-menu-settings.ts)、[extension/tv-menu.css](../../extension/tv-menu.css) | 使用 `data-tune`、`data-action`、`data-dir` 和 `data-value`。不同语言共用动作键 |
| 调整播放器壳和滤镜列表 | [src/player-view.ts](../../src/player-view.ts)、[src/filter-library-view.ts](../../src/filter-library-view.ts) | 搜索和收藏通过视图输入和回调传递。滤镜标识始终是 `path` |
| 新增报时选项 | [src/bezel-settings.ts](../../src/bezel-settings.ts) 的 `TelevisionSettings`、`tvChoices`，补齐翻译和实际显示行为 | 默认值、枚举顺序及可用条件由模型定义。配置只保存稳定键。短标题可由视图单独提供 |
| 调整快捷项或详情布局 | [extension/popup.html](../../extension/popup.html)、[src/bezel-controls.ts](../../src/bezel-controls.ts) | 两个入口分别绑定控件，使用同一快照和 `TVEdit`。快捷区不可克隆或驱动隐藏控件 |
| 修改应用状态或消息 | [src/playback-presentation.ts](../../src/playback-presentation.ts)、[src/popup-protocol.ts](../../src/popup-protocol.ts)、[src/popup-commands.ts](../../src/popup-commands.ts)、[src/popup-bridge.ts](../../src/popup-bridge.ts) | 先验证来源和会话。参数还需校验 source、epoch，沿用请求确认与失败回退 |
| 改变标签页行为 | [src/playback-store.ts](../../src/playback-store.ts)、[src/watch-context.ts](../../src/watch-context.ts)、[src/watch-startup.ts](../../src/watch-startup.ts) | 按标签页维护当前选择、已生效滤镜、调校和观看会话。显示文字仅用于输出 |
| 调整参数和切换 | [src/parameter-commands.ts](../../src/parameter-commands.ts)、[src/filter-commands.ts](../../src/filter-commands.ts)、[src/switch-guard.ts](../../src/switch-guard.ts)、[src/power-controller.ts](../../src/power-controller.ts) | 两入口共用命令，异步提交前后检查请求和草稿 |
| 修改视图数据和控件 | [src/ui-contracts.ts](../../src/ui-contracts.ts)、`src/*-view-model.ts`、[src/ui-controls.ts](../../src/ui-controls.ts)、[src/panel-navigation.ts](../../src/panel-navigation.ts) | 控件消费展示数据并发动作，禁止从样式或译文反推播放状态 |
| 保存和加载 | [src/preferences.ts](../../src/preferences.ts)、[src/playback-preferences.ts](../../src/playback-preferences.ts)、[src/profile-commands.ts](../../src/profile-commands.ts)、[src/display-memory.ts](../../src/display-memory.ts) | 使用既有键。首次读取不能覆盖已收到的收藏和自定义预设变更 |
| 调整布局和视频事件 | [src/player-layout.ts](../../src/player-layout.ts)、[src/video-binding.ts](../../src/video-binding.ts)、[src/frame-driver.ts](../../src/frame-driver.ts)、[src/signal-controller.ts](../../src/signal-controller.ts) | 同一视频只能保留一个有效播放帧调度，切换视频时移除原监听 |
| 处理浏览器能力或图形资源 | [src/browser-api.ts](../../src/browser-api.ts)、[src/renderer.ts](../../src/renderer.ts)、[src/shader-pipeline.ts](../../src/shader-pipeline.ts) | 按入口声明平台接口，实际授权看 Manifest。GPU 资源由渲染对象管理 |

五个 TypeScript 入口分别编译为普通脚本。新增文件按依赖顺序放入相应 tsconfig，同时登记 `scripts/files.txt`。共享模块不能依赖特定页面的控件。生成的 JS 和 `*.generated.ts` 不作为修改入口。

## 新增模块

1. 按下表确定职责。在[角色检查](../../tests/architecture.mjs)中登记一次相对名称，省略 `src/` 和 `.ts`。选择足以完成工作的最窄职责。
2. 在每个使用该模块的编译目标中按依赖顺序登记文件，并按路径顺序加入 [scripts/files.txt](../../scripts/files.txt)。生成文件不进入源码包。
3. 运行 `npm run verify`。架构测试核对磁盘文件、编译输入、角色及源码清单，分目标检查所有手写模块。取消回调、存储与首帧归属由[行为契约](../../tests/contracts.mjs)验证。

| 角色 | 职责和边界 |
|---|---|
| composition | 在 `content.ts` 装配单个标签页，禁止业务分支和 DOM 监听。 |
| model | 管理命令、状态、视图模型、会话策略与数据，不直接依赖 DOM、视图实现、Chrome API 或 WebGL。 |
| view | 绑定 DOM 控件与操作，不直接写入状态仓库或调用存储、Chrome API、渲染器。 |
| catalog | 保存本地化文本与美术数据，读写操作和界面更新由其他模块负责。 |
| runtime | 通过接口协调视频、时序、布局信号与渲染器生命周期。 |
| graphics | 管理 GPU 对象和绘制，存储及播放决策由其他模块负责。 |
| platform | 实现 Chrome、存储和资源访问，DOM 交给页面或视图。 |
| page | 连接具体页面与平台，让视图负责可复用的界面。 |

新文件应沿用相同职责的最窄边界。模板、文案、DOM 和存储各有归属。静态检查覆盖指定标识符、字面量下标和部分跨文件调用。动态属性、间接依赖、角色选择是否合理以及新行为的测试充分性仍需人工评审。

## 本地检查

在根目录运行以下命令。已安装 Chrome for Testing 时可将 RETROCRT_CHROME_BIN 设为其可执行文件绝对路径，跳过浏览器下载。浏览器测试使用临时配置和本地拦截的模拟播放页，仅在测试的 Popup 页面指定目标标签。扩展连接、播放器脚本及播放指令真实运行。

```sh
npm ci --ignore-scripts
npm run verify
npx --no-install playwright-core install chromium
npm run test:browser
npm run test:structure
npm run pack:local
```

装配入口连接有类型约束的接口并启动标签页。播放状态、渲染器生命周期、预设事务和视图状态各有归属。契约测试禁止入口处理业务分支，并覆盖加载乱序、过期导入、路由变化和延迟的上下文恢复。

验证命令构建全部目标，检查清单、声明、颗粒纹理、文档及格式，静态检查手写代码并运行契约测试。浏览器检查无需登录 B 站。[结构测试](../../tests/structure.mjs)在临时副本中给弹窗列表增加包裹层、交换箭头并移除一个字段。需要截图时将 SHOTS 指向仓库外的目录。CI 不会发布。

测试图由 FFmpeg 内置图案生成，无音轨。测试直接读取随源码提供的文件，无需安装 FFmpeg。下列命令用于另行生成等效测试图。

```sh
ffmpeg -f lavfi -i 'testsrc2=size=320x240:rate=12:duration=1' \
  -c:v libvpx -b:v 240k -an tests/chart.webm
```

打包仅收录已审核清单。若新增文件触发检查，先核对来源和用途，再按路径排序登记。不要直接打包工作区。浏览器检查仅验证受控页面，真实站点体验和长期稳定性需独立验收。

## 消息与本地化

[消息模型](../../src/message-model.ts) 可在播放器、Popup、设置中心和 Worker 中使用。Worker 不读取界面偏好。已知异常通过 `AppError.diagnostic` 保留代码和参数，日志使用英文诊断。导入库记录、采样进度和弹窗错误可在展示时按当前语言格式化。原始第三方错误通过 `raw` 保留。旧导入记录中的已知诊断仅在展示时解析，无需重写数据库。

[界面适配](../../src/appearance.ts) 负责语言选择和静态模板翻译。[标签](../../src/ui-labels.ts)、[消息](../../src/messages.ts) 与 [帮助](../../src/help-copy.ts) 分开维护。Chrome 扩展描述与快捷键说明使用 [浏览器语言资源](../../extension/_locales/)，与应用内的四种语言模式独立。详见[工程规范](../../CODING-STANDARDS.zh-CN.md)。
