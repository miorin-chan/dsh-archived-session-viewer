# 查看归档会话的实现与验证

- [中文使用说明](../README.zh.md) · [English guide](../README.md)
- [产品设计](../DESIGN.md) · [项目约定](../AGENTS.local.md) · [变更记录](../CHANGELOG.md)

## 主视图接入与入口

插件依赖 DSH 0.3.0-rc.4 的客户端插槽与共享模块。Host 入口为空，不增加读取接口或存储。
DSH 0.3.0-rc.4 中，`@deepseek-ai/dsh-client-ui-session` 通过 `retainedBy.mainView > 0` 决定当前主会话，
进而驱动原生主对话区和 `@deepseek-ai/dsh-client-ui-sidebar-right`；
而 `@deepseek-ai/dsh-client-ui-workspace` 在 `sessions.list` 或 `workspaces.list` 更新时
会通过 `clearArchivedCurrent()` 自动清掉已归档的 `mainReference` 以及 `localStorage['dsh.sessions.current']`。

基于这一事实，
[控制器](../src/client/viewer.ts)直接以 `sessions.retain(id, { source: 'mainView', facets: { conversation: true } })`
持有归档会话，而不再注册独立的 `main` 面板：

- 当其他普通会话正占用 `mainView` 时，先保留目标归档，再调用一次 `uiWorkspace.openSession(id)`。
  这一步会把旧普通会话干净地退入最近会话列表，同时触发 `uiWorkspace` 自我清空已归档的 `mainReference` 和持久化记录，
  最终只留下本插件的 `mainView` 引用占据主区域。
- 归档切换归档时，先保留新目标再释放旧引用，调用 `layout.beginNavigation()` 和 `layout.selectPanel(null)`，
  全程不经过 `uiWorkspace`，也不向列表发布中间 `null`。
- 当任意其他会话获得 `mainView > 0` 时，控制器同步释放自身归档引用，零空白帧让位给原生会话。
- 打开全局面板（如设置）时，归档像普通会话一样留在主区域后方，仅把 `viewing` 更新为 `null`。

插件启用期间提供 `miorinArchivedSessionViewer` 服务，供共享列表和其他插件按需使用。服务名称、
授权项和打开结果约定由共享包的 [archive 入口](../../../packages/dsh-session-list/src/archive-service.ts)统一维护。

- `open(sessionId: SessionId): boolean` 同步返回归档是否已接管主视图。
  「工作区切换」和「引用到新对话」仍只传会话 ID。
  调用方收到 `true` 后关闭选择界面。`false` 只表示拒绝该目标。
  服务缺失、调用异常或异步返回都视为不可用，归档不会转去普通会话入口。
- `viewing.getSnapshot()` 只返回当前可见归档的 `SessionId` 或 `null`（打开全局面板时为 `null`）。
  `viewing.subscribe(listener)` 返回取消订阅函数。
  切换目标直接发布新编号，列表无需接触会话引用、标题或正文。
- `viewLabel()` 按当前界面语言返回归档行的只读查看提示，供悬浮卡片和读屏说明共用。

## 侧栏与构建

[客户端入口](../src/client/index.tsx)在同一个生命周期内注册原生标题栏标识、输入区覆盖层、
文档捕获护栏、可选的右侧边栏标签清理器、上下文菜单以及共享会话列表。
列表通过 `@miorin/dsh-session-list` 的 `mountSessionList` 接入，
负责[共享会话列表设计](../../../packages/dsh-session-list/DESIGN.md)中的优先级、定位和回退。
「常驻会话」接管或交还侧栏时，主视图中的归档引用保持不变。
会话菜单独立注册，缺少列表所需的插槽查询能力或原生浏览区时仍可查看归档。

[构建脚本](../scripts/build.mts)内联共享库和样式，
运行时仅从宿主加载 React 系列模块和 `@deepseek-ai/dsh-client-ui-primitives`。
共享库复用 DSH 的工作区组件和 `clsx`，并复用共享只读守卫包 `@miorin/dsh-readonly-conversation`，
随包保留[共享库许可](../LICENSE.dsh-session-list)、[只读守卫许可](../LICENSE.dsh-readonly-conversation)、
[DeepSeek 许可](../LICENSE.deepseek-harness)和 [clsx 许可](../LICENSE.clsx)。

## 归档标识、三区护栏与右侧边栏

[界面组件](../src/client/ui.tsx)只提供两个轻量插槽入口：

- `ArchiveBadge` 挂载到 `conversation.session.header.actions`（`order: -30`，
  位于工作区标签 `-20` 和预设切换 `-10` 之前）。
  非当前打开的归档直接返回 `null`；
  归档打开时渲染带有 `data-asv-badge={sessionId}` 的原生 `Tag`（「已归档 · 只读」）以及随组件挂载、
  按会话 ID 严格限域的 `<style>`。
- `RestoreButton` 挂载到 `conversation.input.overlay`。
  有 `workspace/unarchiveSession` 授权时，在原生输入卡片上铺设透明按钮并施加虚线边框样式
  （参考 `@deepseek-ai/dsh-client-ui-conversation` 0.3.0-rc.4 `InputBar.module.css` 的 `.cardWorkspaceTrigger`）。

[操作规则](../src/client/controls.ts)和[限域样式](../src/client/styles.ts)共用 `archiveZones()` 生成的选择器，
仅在有归档打开时挂接 `document` 捕获阶段事件监听，普通会话零额外 DOM 监听开销。
护栏覆盖三个区域：

1. **对话区与右侧边栏子代理**（`[data-conversation-content][data-conversation-session="..."]`）：
   控制器同时追踪归档的 `retainedBy.sidebarChat > 0` 子代理后代并纳入同一套只读阻断与规则。
   对话区规则与互补 CSS 由共享包 `@miorin/dsh-readonly-conversation`（`createReadonlyConversationGuard`）统一提供，
   放行原生阅读清单（复制、问答复制、分支、用量、链接、文件链接与提及、压缩摘要、附件图片、代码操作、
   交付物与方案卡片、历史导航、工具折叠、待办面板折叠、会话面板只读行/打开子代理侧栏/项目目录菜单、
   宽度拖拽手柄），完整放行轨迹与统计两个内置只读视图，并放行带 `ARCHIVE_SAFE` 的第三方插件控件；
   屏蔽内置计划任务与时间线插件，以及未声明安全的第三方插件控件。
   当第三方插件通过 `conversation.hero.frame`、`conversation.chat.markdown.fence` 等 HOC 或工厂插槽包裹原生内容时，JS
   校验与 CSS `@scope (...) to (:is([data-slot-children], [data-slot-factory-children])[data-plugin^="@deepseek-ai/"])`
   均在宿主重入边界处归还原生归属，避免包裹层误伤左侧回合导航条和正文阅读控件。
   网页链接不再截断传播，直接沿用宿主（含侧栏浏览器偏好）的原生行为。
2. **原生标题栏**（`header:has([data-asv-badge="..."])`）：隐藏计划任务和实时共享入口，
   将 `@miorin/dsh-agent-preset-switch` 降级为静态只读展示并拦截点击与键盘激活，保留面包屑、视图切换、
   工作区标签、活动中心、会话菜单和右侧边栏按钮。
3. **右侧边栏**（`[data-sidebar-right-session="..."]`）：通过样式和捕获拦截隐藏并阻止 `terminal`、`schedule`、
   `timeline` 入口；捕获阶段拦截 `terminal.new` 快捷键（读取可选 `shortcuts` 服务中的当前绑定，默认
   `Ctrl+\``）；
并通过可选 `ctx.inject(['sidebarRight'])` 自动关闭当前归档里已打开或被布局恢复的 `terminal`、`schedule`、`timeline` 标签。
其余工作区与只读标签（`files`、
   文本预览、压缩摘要、变更审阅、方案、浏览器、外部打开、会话检查器、版本工作台等）照常放行。

## 阻断与原地取消归档

归档打开时，[控制器](../src/client/viewer.ts)经 `conversation.blocks` 为主归档及其打开的侧栏子代理设置输入阻断，
使原生编辑器只读并显示原因文案，同时避免覆盖其他功能设置的阻断。
`conversation.composer` 链在选出审批或提问时仍保留回退输入区，样式隐藏接管卡片，避免归档出现待答界面。

点击输入卡片或外部（如侧栏菜单）触发取消归档后：一旦 `workspaces.list` 移除该归档编号，
或 `uiWorkspace.unarchiveSession` 成功返回，若当前未处于全局面板，
`handoff()` 先调用 `uiWorkspace.openSession(id)` 让宿主接手 `mainView`，
再释放本插件的引用并清除所有输入阻断与护栏，实现原地无缝切换。
若此时正停留在全局面板，则仅释放归档占用而不抢回焦点。
取消归档失败时保留归档视图和阻断，通过原生 `Toast` 提示并提供重试。

## 升级时验证

1. 按[源码构建说明](../README.zh.md)准备依赖后，执行 `npm test` 和 `npm run check`，核对运行文件、类型版本与启停测试。
2. 在隔离 Web 配置中分别测试独立安装和会话计划。核对侧栏、会话搜索、工作区树和引用两端。
   查看中启停「常驻会话」，检查选中行、悬浮提示、菜单与主视图保持。
3. 对照原生聊天检查深浅色、窄屏、键盘焦点、原生标题栏「已归档 · 只读」标识与工作区/预设标签对齐，
   以及 `localStorage['dsh.sessions.current']` 未持久化归档 ID。
4. 逐项验证文件链接、文件提及、压缩摘要、交付物与方案卡片、版本工作台回合横幅、网页链接、
   图片、用量、轨迹与统计视图、分支、引用、翻译和子代理侧栏只读查看；确认终端入口隐藏、`Ctrl+\`` 被拦截、
   已有终端/计划任务/时间线标签自动关闭，标题栏计划任务/实时共享隐藏、预设切换不可点。
5. 用点击输入区、回车和外部取消归档验证原地切换为普通可写会话，以及全局面板后方外部取消归档不抢焦点。
6. 执行 `node tools/new-dsh-plugin/cli.mts --check plugins/dsh-archived-session-viewer` 与 `npm pack --dry-run --json`，
   确认运行文件、许可、图标、八种语言和文档齐全。
