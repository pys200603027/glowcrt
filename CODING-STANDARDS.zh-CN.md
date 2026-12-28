# 编码规范

[English](CODING-STANDARDS.md) · **简体中文**

本规范适用于手写 TypeScript。长期状态归属明确，临时变量就近声明。构建目标和模块边界见[工程指南](docs/zh-CN/ARCHITECTURE.md)。

## 先找到状态所有者

- 每个播放标签页的选择、调校与播放偏好由 [PlaybackStore](src/playback-store.ts) 管理。通过命令提交变更。视图和弹窗读取快照，不另存播放状态。
- 视频、回调、计时器及 GPU 资源各有生命周期。分别查看[视频绑定](src/player-media.ts)、[帧调度](src/frame-loop.ts)、[绘制重试](src/frame-presenter.ts)和[渲染会话](src/renderer-session.ts)。搜索、滚动和焦点跟随对应视图。
- 布局调整限定在视图。如果按钮发出的意图变化，再查命令及保护逻辑。保留动作键、存储键、消息字段、翻译键和 Uniform ID。
- 为触发操作或接收更新的元素指定稳定的 ID 或组件内唯一的 `data-*` 标识。直接绑定滚动容器。即使布局看起来完全相同，增加一层容器也会改变 `parentElement`，应在[结构测试](tests/structure.mjs)中覆盖这种变化。

## 播放入口边界

- [content.ts](src/content.ts) 只创建组件、连接依赖和启动。新行为放到相应模块，禁止在入口保存会话变量、判断业务条件、注册 DOM 事件或绘制帧。
- 消费方用窄接口描述所需操作。只读视图只接收状态和订阅能力，写操作交给命令。外部依赖通过工厂或回调传入，不传整份应用对象。需要延后读取时使用回调，构造期间不得调用尚未连接的回调。
- 修改状态前先找到负责提交它的模块。新增手写模块在[模块检查](tests/architecture.mjs)中登记唯一职责，加入使用它的各个 `tsconfig`，按序更新[源码清单](scripts/files.txt)。新增业务约束需补充[行为测试](tests/contracts.mjs)。

## 声明与阅读顺序

| 范围 | 阅读顺序 |
|---|---|
| 文件或入口闭包 | 依赖和类型 → 常量、共享状态 → 入口及相关辅助函数 → 启动与清理 |
| 类 | 静态字段 → 实例字段 → 构造函数 → 访问器 → 公共操作 → 私有辅助方法 |
| 函数 | 前置条件和提前返回 → 主要路径 → 结果与回退处理 |

字段按用途分组，先列公开状态再列内部资源。保持字段初始化和有副作用的注册顺序。构造参数属性保留在构造函数中。需要保留 `this` 的箭头事件处理器可以跟方法放在一起。不要为排序改变回调绑定或把读取移到初始化之前。

局部变量在第一次使用时就近声明，优先 `const`，重新赋值才用 `let`。循环临时量留在循环内。按职责拆分长函数，让调用者能读出执行路径。例见 [presentFirstFrame](src/frame-presenter.ts)，首帧失败后明确判断能否继续绘制旧预设。

## 命名和接口

| 对象 | 项目惯例 |
|---|---|
| 文件 | 小写短横线，如 `popup-filter-view.ts` |
| 类、接口、类型、枚举 | PascalCase，如 `PlaybackState`。接口不加 I 前缀。 |
| 局部变量、字段、函数 | camelCase。数据用名词，变更操作用动词，如 `setFavorite`。 |
| 布尔值和事件 | 使用判断或动作，如 `isClosed`、`hasStarted`、`handleVolumeChange`。 |
| 固定常量 | 可用 UPPER_SNAKE_CASE。普通局部常量仍用 camelCase。 |
| 单位与缩写 | 区分 `videoWidth`、`layoutWidthCssPx`、`outputWidthPx` 和 `loadMs`。允许 gl、UV、ID 及短循环的索引。 |

`selectedPresetId` 表示已选项，关闭滤镜后仍保留。`requestedPresetId` 表示切换目标。`appliedPresetId` 由实际呈现状态决定。禁止从 UI 文案或样式推断播放状态。

多个布尔选项使用具名对象。含义明确的单个开关可以保留一个布尔参数。异步函数返回 `Promise`，跨越 `await` 后按需复查会话、请求和草稿身份。

```ts
changeTelevision(next, { persist: true, redraw: false });
setEffect(id, { persist: true, resume: true });
```

## 提交前

1. `npm run format` 整理手写 TypeScript、测试和 JavaScript 工具。Prettier 统一使用 2 空格、行宽目标 110。生成文件和资源不手工排版。
2. `npm run verify` 检查文件名、编译、资源、语法、命名、类成员顺序、格式和契约。规则见 [ESLint 配置](eslint.config.mjs)。例外须局部说明原因。
3. 人工评审命名含义、单位、资源所有权及初始化依赖。注释解释约束和原因。涉及显示或交互时执行[受控浏览器验证](docs/zh-CN/TESTING.md)。

## 语言资源与诊断

- 在 [messages.ts](src/messages.ts) 中定义稳定英文标识，按简体、英文、繁体顺序提供模板。数值和文件名使用 `{0}`、`{1}` 等占位符。双语模式沿用简体反馈和已有英文副标题。
- 业务层通过 `new AppError("zipSize")` 抛出已知错误。跨页面或持久化传递 `msg("missingShader", index)`。展示时用 `localize` 或 `translate`。用户名称和编译器输出按原文显示，避免把拼好的句子拿去查词典。
- 固定标签集中在 [ui-labels.ts](src/ui-labels.ts)，对应词典为 [copy.ts](src/copy.ts) 和 [zh-tw.ts](src/zh-tw.ts)。先用 `bindStaticCopy` 收集模板节点，再写入用户数据。修改 HTML 时同步检查词条。
- 日志用稳定英文事件名和结构化字段。业务判断使用状态码，禁止匹配翻译结果。常规构建包含 `npm run check:localization`。译文含义、布局和动态输入仍需单独审阅。
