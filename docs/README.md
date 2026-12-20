# 查看归档会话的实现与验证

- [中文使用说明](../README.zh.md) · [English guide](../README.md)
- [产品设计](../DESIGN.md) · [项目约定](../AGENTS.local.md) · [变更记录](../CHANGELOG.md)

## 主区域与入口

插件依赖 DSH 0.3.0-rc.4 的客户端插槽与共享模块。Host 入口为空，不增加读取接口或存储。
[客户端入口](../src/client/index.tsx)在 `main` 注册独立面板，使用 `layout.selectPanel` 切换主区域，保留普通会话选择。
侧栏的归档行、搜索结果、眼睛按钮与会话菜单都请求同一个面板打开目标。

面板注册期间提供 `miorinArchivedSessionViewer` 服务，供共享列表和其他插件按需使用。服务名称、
授权项和打开结果约定由共享包的 [archive 入口](../../../packages/dsh-session-list/src/archive-service.ts)统一维护。

- `open(sessionId: SessionId): boolean` 同步返回面板是否接手，后续加载和失败重试在主区域内处理。
  「工作区切换」和「引用到新对话」仍只传会话 ID。
  调用方收到 `true` 后关闭选择界面。`false` 只表示拒绝该目标。
  服务缺失、调用异常或异步返回都视为不可用，归档不会转去普通会话入口。
- `viewing.getSnapshot()` 只返回正在查看的 `SessionId` 或 `null`。
  `viewing.subscribe(listener)` 返回取消订阅函数。
  加载中、打开成功和加载失败均保留目标编号。
  切换目标直接发布新编号，同一目标的重试和改名不会重复通知。
  离开面板、目标失效或停用时发布 `null`。
  列表无需接触会话引用、标题或正文。
- `viewLabel()` 按当前界面语言返回查看操作的文案。

## 侧栏与构建

插件在面板注册后，将同一服务对象传给 `@miorin/dsh-session-list` 的 `mountSessionList`。
列表负责[共享会话列表设计](../../../packages/dsh-session-list/DESIGN.md)中的优先级、定位和回退。
「常驻会话」接管或交还侧栏时，主面板和会话引用保持不变。
撤销面板时才一起撤销列表和服务。
眼睛按钮仍注册在 `sidebar.workspaces.session.row.action`，由共享列表镜像到自有插槽。
缺少列表所需的插槽查询能力或原生浏览区时，原有按钮和会话菜单仍可在各自的入口使用。

[构建脚本](../scripts/build.mts)内联共享库和样式，
运行时仅从宿主加载 React 系列模块和 `@deepseek-ai/dsh-client-ui-primitives`。
共享库复用 DSH 的工作区组件和 `clsx`，随包保留[共享库许可](../LICENSE.dsh-session-list)、
[DeepSeek 许可](../LICENSE.deepseek-harness)和 [clsx 许可](../LICENSE.clsx)。

## 会话与导航

[面板状态](../src/client/viewer.ts)核对会话目录、工作区归档集合、
`session/events` 与 `session/follow` 授权，排除子代理、侧边会话和空白会话。
同一客户端只持有一个归档目标。`sessions.retain` 请求 `conversation`，等待 `ready` 后再确认 `openState`。
只有当前引用的打开结果可用于显示。失败时释放引用，重试重新获取。
目标被删除、解除归档、目录失效或授权撤销时，清除标题和正文。

切换归档时保留进入前的面板。返回箭头和归档区域获得焦点时的 Esc 回到该面板，原面板已卸载时回到普通聊天。
用户从侧栏选择其他页面时，插件根据 `layout.panelInfo` 释放引用并解除订阅。
停用时只在归档仍占据主区域的情况下返回。

## 原生聊天与操作限制

[归档面板](../src/client/native.tsx)向 `SessionProvider` 传入归档引用，在会话作用域内再次核对 ID，
用 `conversation.content` 和 `conversation.session` 的 `chat` 视图呈现历史。
消息分组、历史加载和工具卡片由 DSH 管理。
正文选用 `embedded`，避免将隐藏的输入框注册成整个页面默认接收粘贴文件的主输入框。

[事件处理](../src/client/controls.ts)和[样式](../src/client/styles.ts)仅限制归档正文。
保留复制、折叠和历史导航，隐藏输入区、分支及选区操作，并拦截上下文菜单、拖放和提交等交互。
这些限制依赖当前版本的控件标记。原生组件可自动加载图片、附件和较早的消息，并按 DSH 自身规则读写归档会话的本地草稿。

## 升级时验证

1. 按[源码构建说明](../README.zh.md)准备依赖后，执行 `npm test` 和 `npm run check`，核对运行文件、类型版本与启停测试。
2. 在隔离 Web 配置中分别测试独立安装和会话计划。核对侧栏、会话搜索、工作区树和引用两端。
   查看中启停「常驻会话」，检查选中行、眼睛按钮、菜单和面板交接。
3. 对照原生聊天检查深浅色、窄屏、键盘焦点、长会话、复制和工具卡片。
   检查隐藏的操作、切换后当前会话的选择和草稿，以及归档状态。
4. 执行 `npm pack --dry-run --json`，确认运行文件、许可、图标、八种语言和文档齐全。
