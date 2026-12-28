# 003 · 播放状态

[English](../../decisions/0003-state-management.md) · **简体中文**

**背景**　多个标签页可共用已保存的偏好，同时播放不同视频。用户也可能在调参期间关闭工具栏弹窗。

**决策**　每个标签页维护一个 [PlaybackStore](../../../src/playback-store.ts)，通过命令提交变更。草稿和请求标识保留在播放器端，由[弹窗会话](../../../src/popup-session.ts)发送快照。持久设置使用 [Preferences](../../../src/preferences.ts)。

**代价与验证**　通知可能合并发送。等待异步操作后重新核对归属，集合变化时整体替换。用[契约测试](../../../tests/contracts.mjs)检查标签页隔离、断开连接、草稿保护和过期写入。
