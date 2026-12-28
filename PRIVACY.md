# GlowCRT · Privacy / 隐私说明

v0.12.0 · [English](#english) · [简体中文](#简体中文)

## English

**Playback.** On `www.bilibili.com/video/` and `www.bilibili.com/bangumi/play/`, GlowCRT uses video frames, player dimensions and playback state locally to render filters, TV bezels and on-screen controls. The toolbar popup checks the active tab. During import management and backup restoration, the extension can query open tab IDs and send internal messages to check for active filters and unsaved adjustments.

**Storage.** GlowCRT requires no account. It does not collect credentials, persist video frames or send viewing data to a project server. Bilibili handles its own site traffic. Preferences, favorites, profiles and adjustments stay in local extension storage. Imported packs and preset diagnostics use IndexedDB.

**Removal.** Manage stored data in Settings. Disabling or deleting one imported filter retains the pack's shared files. Delete the whole pack to remove its files. Uninstalling clears extension-local data. Delete exported files separately.

**Settings and backups.** Neither format is encrypted. The settings JSON can contain personal profile names, favorites, adjustments, imported pack names, IDs, file fingerprints, relative preset paths and status, including disabled or removed entries. These paths are relative to each pack. The full ZIP also contains original imported files. Keep both formats private.

**Performance sampling.** Optional measurements stay in the current page’s memory until the session ends. An exported JSON file may contain video IDs, titles, part numbers, timestamps, browser and platform details, GPU model when available, playback metrics, error details and filter IDs that include paths within imported packs. The file is unencrypted. Remove sensitive details before sharing.

**Reports.** Use the repository issue tracker for general questions when available. Never post settings exports, full backups, personal data, private links, unredacted diagnostics or material you cannot share. For a sensitive report, ask the maintainers how to contact them privately before sharing any details. If there is no verified private channel, withhold sensitive information.

## 简体中文

**播放处理**　在 `www.bilibili.com/video/` 和 `www.bilibili.com/bangumi/play/` 页面，GlowCRT 在本机使用视频帧、播放器尺寸和播放状态绘制滤镜、电视外框与屏显。工具栏弹窗检查当前标签页。管理导入资源或恢复备份时，扩展可查询已打开的标签页 ID，并发送内部消息，检查正在使用的滤镜和未保存的调校。

**数据存储**　GlowCRT 无需注册账号，不采集登录凭据，不持久保存视频帧，也不向项目服务器发送观看数据。B 站自行处理站内请求。偏好、收藏、方案和调校保存在本机扩展存储中，导入包和预设诊断保存在 IndexedDB。

**删除数据**　可在设置中心管理本机数据。禁用或删除单个导入滤镜会保留包内共享文件。清除包文件请删除整个包。卸载扩展会清除扩展本地数据，已导出的文件需另行删除。

**配置与备份**　两种文件都未加密。配置 JSON 可能包含用户命名的方案、收藏、调校、导入包名称、标识、文件指纹、预设在包内的相对路径和状态，包括已禁用或已移除的记录。完整 ZIP 备份另含导入包原文件。两种文件都请妥善保管，避免公开分享。

**性能采样**　可选的采样记录保留在当前页面内存中，直至会话结束。导出的 JSON 可能包含视频编号、标题、分 P、时间、浏览器和平台信息、可获取的 GPU 型号、播放指标、错误详情，以及带有包内路径的滤镜标识。文件未加密，分享前请移除敏感信息。

**反馈问题**　仓库开放 Issues 后，可在其中反馈一般问题。请勿公开配置文件、完整备份、个人数据、私密链接、未脱敏的诊断记录或无权分享的素材。敏感问题请先向维护者询问私密联系方式，再提供必要详情。没有可核实的私密渠道时，请勿发送敏感信息。
