# 国际化

[English](../INTERNATIONALIZATION.md) · **简体中文**

先确定文字何时产生、显示和更新，再选择表示方式。界面支持 `zh-CN`、`zh-TW`、`en` 和 `bilingual`。双语模式使用简体中文反馈并保留现有英文副标题。Chrome 单独本地化扩展描述和快捷键名称。

| 文本类型 | 修改位置 | 显示方式 |
|---|---|---|
| 固定界面标签 | [源标签](../../src/ui-labels.ts)、[英语](../../src/copy.ts)、[繁体](../../src/zh-tw.ts) | `copy(uiLabels.cabinet)` |
| 静态模板 | HTML 和两份词典，包含无障碍文字 | 注入用户数据前调用 `bindStaticCopy` |
| 电视菜单短文案或帮助 | [菜单](../../src/player-menu-settings.ts)、[帮助](../../src/help-copy.ts) | 结合实际空间控制各段长度 |
| 带参数的反馈 | [消息](../../src/messages.ts)、[消息模型](../../src/message-model.ts) | 在[界面适配层](../../src/appearance.ts)显示时翻译 |
| 扩展元数据 | [Chrome 语言文件](../../extension/_locales/) | `en`、`zh_CN`、`zh_TW`，对应扩展清单中的键 |

## 示例

缺少着色器条目时，已有的 `missingShader` 模板接收一个索引。共享命名空间中在失败位置抛出 `new AppError("missingShader", index)`。跨模块时调用 `diagnosticOf(error)`，传递得到的 `Message`，由界面调用 `localize(message)`。使用 `isMessage` 校验不可信对象。Worker 无需访问界面偏好。

- 三个模板使用稳定的英文标识和相同的占位符索引。数值、资源名称和文件路径与句子分开传递。
- 日志使用事件标识和结构化字段，不包含隐私数据。保留浏览器、编译器、未知旧记录的原始诊断，以及用户名和着色器标识。禁止根据展示文字进行逻辑判断。
- 运行 `npm run check:localization`，检查词典结构、可识别的字面量调用、部分文本和属性、已声明例外以外的源码字面量及 Chrome 键名。变化时人工检查动态文字、提示和布局。静态检查无法确认语义或所有运行时拼接的字符串。

## 文档

仓库指南提供英文和简体中文。根目录使用 `NAME.md` 与 `NAME.zh-CN.md` 配对。`docs/` 下英文文档在 `docs/zh-CN/` 保持相同相对路径。架构决策编号一致，顶部保留语言切换，文档链接优先指向当前语言。简短声明使用单文件双语。[开发指令](../../AGENTS.md)和[许可证](../../LICENSE)保留唯一英文原件。

运行 `npm run check:docs`，检查配对结构、本地链接与锚点、示例和版本引用。人工核对术语、遗漏及限制条件的含义。链接正确或命令相同无法证明译文准确。
