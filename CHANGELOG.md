# Changelog / 变更记录

## 0.12.0

### Release overview / 版本概览

- Renamed RetroCRT to GlowCRT. The new icon includes a simplified 16 px version. Existing backup files keep the same format.
- RetroCRT 更名为 GlowCRT，新增 16 px 简化图标。沿用原有备份格式。

- Watch Bilibili with three original filters and four TV cabinets. Compare against the original, adjust the picture, save profiles and manage trusted local imports.
- 三款自研滤镜、四款电视机身，支持原画对比、画面调节、观看方案和本地滤镜管理。
- Added the RCRT channel mark and kept the original Triple Wiggle leopard. Graphite TV keeps the saved cabinet choice. The first paused seek now has a defined video texture even when decoding starts late.
- 复古频道换用 RCRT 台标，「一腚三连」保留原版回头豹。石墨电视保留已有选择。修复首帧解码较晚时暂停跳转可能导致外框消失的问题。
- Clarified which details are exported, added private reporting instructions and paired the installable ZIP with its exact source and checksums.
- 补充导出数据说明及私密反馈指引，提供可加载扩展、对应源码和校验清单。

### P6-T · CI checks / 持续集成检查

- Timed the initial popup state and command reply separately in browser tests. Verified saved profile changes and restored playback. Updated lint dependencies and the three Node 24 actions, and added an explicit dependency audit.
- 浏览器测试分别记录弹窗初始状态和命令回复耗时，核对方案写入和播放效果恢复。更新代码检查依赖，将三项工作流操作切换至 Node 24，单独执行依赖审计。

### P6-R · GitHub preparation / GitHub 上传准备

- Clarified installation from source, added a private reporting guide and issue templates, and added a check that tracked files match the source archive inventory.
- 区分源码构建和扩展包安装，补充私密反馈说明和问题模板，增加 Git 跟踪文件与源码包清单的一致性检查。

### P6-Q · Popup navigation / 弹窗操作

- Placed the previous and next arrows on either side of the current filter. Highlighted both settings links while keeping the entire header clickable.
- 前后切换箭头分列当前滤镜名称两侧。突出两处设置入口，保留整行标题的点击范围。

### P6-P · Popup architecture / 弹窗架构

- Separated popup navigation, library, controls, parameter editing and tab connections. Returning to the library keeps the scroll position. New searches start at the top even after layout changes.
- 拆分弹窗导航、滤镜库、首页控件、参数编辑和标签页连接。返回滤镜库时保留滚动位置，调整布局后新搜索仍回到顶部。

### P6-O · Popup settings / 弹窗设置

- Open filter and bezel settings from the full-width card headers. The top strip remains dedicated to the two switches and their link.
- 点击卡片标题整行即可进入滤镜或外框设置。顶部保留两个效果开关和联动操作。

### P6-L · Documentation / 文档国际化

- Paired English and Simplified Chinese guides and decision records. Aligned contribution, privacy and brand text. Corrected the player entry description and the source archive reference. Added checks for documentation and release metadata.
- 工程指南和架构决策提供英文与简体中文对照，统一贡献、隐私与品牌说明。修正播放器入口职责和配套源码包引用。新增文档及打包元数据检查。

### P6-J · Contributor workflow / 贡献流程

- Added shared AI instructions, decision records, UI and localization guides, testing guidance and a pull request checklist. Added source coverage and role checks across five build targets. No runtime changes.
- 提供统一的 AI 协作指令、架构决策、界面和国际化指南、测试及提交清单。检查五个编译目标中的源码覆盖及模块职责，运行时保持不变。

### P6-I · Localization / 国际化

- Separated playback and popup decisions from translated text with stable codes. Fixed English and Traditional Chinese import, sampling, help and diagnostic messages. Added localized Chrome metadata and build-time catalog checks.
- 通过稳定代码将播放器和弹窗的状态判断与译文分离。修复英语和繁中导入、采样、帮助与诊断提示。增加本地化的 Chrome 元数据和构建期语言资源检查。

### P6-G · Player entry / 播放入口

- Limited the entry script to composition and startup. Separated session, filter selection, rendering, parameter and UI lifetimes. Added tests for dependency boundaries, stale asynchronous work and resource disposal. Permissions and stored data formats stayed unchanged.
- 播放入口仅装配和启动。会话、滤镜选择、渲染、调参与界面各自管理生命周期。增加依赖边界、异步过期任务和资源释放测试。权限和存储格式保持不变。

### P6-F · Readability / 可读性

- Grouped fields and state by owner. Distinguished requested, selected and displayed presets. Separated first-frame dispatch and popup cards. Clarified named options. Added [coding standards](CODING-STANDARDS.md) and checks for naming, declaration order, formatting and material data.
- 按归属整理字段与状态。区分请求、已选与实际显示的预设。拆分首帧流程和弹窗卡片，明确具名选项。加入[编码规范](CODING-STANDARDS.zh-CN.md)及命名、声明顺序、格式和材质数据检查。

### P6-E · State and commands / 状态和命令

- Isolated playback by tab. Separated commands, view models and controls. Shared filter switching, parameter edits and unsaved-change protection across player and popup. Reused local persistence for favorites, profiles, custom presets and scene tuning. Added tests for stale callbacks, async edits, write order and module boundaries.
- 按标签页隔离播放状态，分离命令、视图模型与控件。播放器和弹窗共用切换、调参及未保存保护。收藏、方案、自定义预设和场景调校复用本地存储接口。增加过期回调、异步调参、写入顺序和模块边界测试。

### P6-D · UI structure and verification / 界面结构与验证

- Removed the hidden player home. Separated player views, status presentation and popup commands. Unified TV settings and validation while preserving layout and permissions. Added type contracts, isolated Chromium tests, layout perturbations, lint, incremental formatting and local build checks.
- 移除隐藏播放器首页，分离播放器视图、播放状态显示和弹窗命令。统一电视设置及校验，保留布局与权限。增加类型契约、隔离 Chromium 测试、布局扰动测试、静态检查、增量格式化和本地构建检查。

### P6-B · Source preparation / 源码准备

- Prepared source and loadable packages from P4 R10 with GPL v3, inventories, local notices, privacy information, bilingual setup instructions, reproducible packaging and checksums. Added notices to Settings. Sampling exports read the manifest version. Preserved filters, bezels and site access.
- 从 P4 R10 整理源码和可加载包，提供 GPL 第 3 版、资源清单、本地声明、隐私说明、中英文安装指南、可复现打包及校验值。设置中心可查看声明，采样导出改读扩展清单版本。滤镜、外框和访问范围保持不变。
