# 参与 GlowCRT 开发

[English](CONTRIBUTING.md) · **简体中文**

## 反馈问题

仓库开放问题跟踪功能后，请在 Issues 中选择[问题反馈](.github/ISSUE_TEMPLATE/bug_report.md)或[功能建议](.github/ISSUE_TEMPLATE/feature_request.md)模板。报告缺陷时请提供以下信息。截图请遮盖账号和个人信息，优先使用自制的短测试片。

- 扩展版本、Chrome 版本、操作系统和界面语言。
- 窗口模式、实际解码尺寸、所用滤镜及外框模式。
- 操作步骤、预期结果、实际结果和复现频率。

公开反馈和提交中不得包含完整备份、私密链接、未脱敏的采样记录、个人路径、密钥、私人对话或无权分享的文件。涉及敏感信息时，请按[安全问题反馈指南](SECURITY.md#简体中文)处理。参见[隐私说明](PRIVACY.md#简体中文)。

## 开始修改前

先读[项目指令](AGENTS.md)、[编码规范](CODING-STANDARDS.zh-CN.md)和相关的[架构路径](docs/zh-CN/ARCHITECTURE.md)。扩大权限或站点范围、增加运行时依赖、改动已审核设计及删除用户数据前，请先与维护者讨论。保持改动聚焦，提交者负责检查差异和验证结果。

从含 `package.json` 的仓库根目录启动。Codex 与 Cursor 共用 `AGENTS.md`，[Claude Code 入口](CLAUDE.md)和 [Copilot 指令](.github/copilot-instructions.md)引用同一文件。是否自动加载取决于客户端设置，必要时请明确要求工具先读根指令。个人偏好请留在本地。

## 提交改动

1. 按[构建说明](README.zh-CN.md#从源码构建)准备环境。新增手写模块时，在[架构检查](tests/architecture.mjs)中登记职责，按依赖顺序加入使用它的 TypeScript 编译目标，并审核[源码清单](scripts/files.txt)中的路径。清单按路径排序。
2. 限制格式化范围。`npm run format` 覆盖手写 TypeScript、测试和 JavaScript 工具。不要提交构建生成的 JS、本地依赖或个人导出文件。
3. 运行 `npm run verify`。涉及界面或播放消息时，按[测试指南](docs/zh-CN/TESTING.md)再运行 `npm run test:browser` 和 `npm run test:structure`。修改检查时说明原因并验证预期行为，禁止为掩盖失败而放宽规则。
4. 同步更新中英文版本。按需查阅[界面规范](docs/zh-CN/DESIGN-SYSTEM.md)、[国际化指南](docs/zh-CN/INTERNATIONALIZATION.md)和[架构决策](docs/zh-CN/decisions/README.md)。在[合并请求](.github/pull_request_template.md)中说明改动、证据、跳过的检查及未测平台。

只贡献你有权按 [GPL-3.0-only](LICENSE) 提供的内容。新增资源请注明作者、来源和许可。参见[资源说明](docs/zh-CN/SOURCE.md)。
