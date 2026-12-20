# 查看归档会话的实现与验证

- [中文使用说明](../README.zh.md) · [English guide](../README.md)
- [产品设计](../DESIGN.md) · [项目约定](../AGENTS.local.md) · [变更记录](../CHANGELOG.md)

## 主区域与入口

插件依赖 DSH 0.3.0-rc.4 的客户端插槽与共享模块。Host 入口为空，不增加读取接口或存储。
[客户端入口](../src/client/index.tsx)在 `main` 注册独立面板，使用 `layout.selectPanel` 切换主区域，保留普通会话选择。
侧栏行尾按钮与会话菜单使用同一入口，侧栏整行点击和原生搜索继续由 DSH 处理。

面板注册期间提供 `miorinArchivedSessionViewer` 服务，唯一方法为 `open(sessionId: SessionId): boolean`。
返回 `true` 表示面板已接手，后续加载和失败重试在主区域内处理。
调用方收到 `true` 后关闭自己的选择界面。缺少服务、返回 `false` 或调用失败时，调用方保留原有行为。
「工作区切换」和「引用到新对话」只传会话 ID，不传消息位置。
各插件可独立启停。

## 会话与导航

[面板状态](../src/client/viewer.ts)核对会话目录、工作区归档集合、`session/events` 与 `session/follow` 授权。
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

1. 执行 `pnpm install --frozen-lockfile`、`npm test` 和 `npm run check`，核对运行文件、类型版本与启停测试。
2. 在隔离 Web 配置中分别测试独立安装和会话计划。
   核对侧栏、会话搜索、工作区树、引用两端和开关。
3. 对照原生聊天检查深浅色、窄屏、键盘焦点、长会话、复制和工具卡片。
   检查隐藏的操作、切换后当前会话的选择和草稿，以及归档状态。
4. 执行 `npm pack --dry-run --json`，确认运行文件、图标、八种语言和文档齐全。
