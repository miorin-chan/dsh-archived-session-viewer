# View archived chats

[简体中文](README.zh.md)

Show archived chats in the sidebar, then click a chat or select it in sidebar search.
Hover over an archived row to see whether you can open it in read-only mode.
You can also press Enter or Space on the row or choose **View archived chat** from the chat menu.
The chat opens in DSH’s main area with its original message groups and tool cards.
It stays archived. Use the back arrow to return to the previous screen, or choose another chat in the sidebar.

With the workspace switcher, show archived chats in session search or the workspace tree.
Click a result or use the arrow keys and Enter.
With **Reference in new chat**, follow ↙ or **↗ Referenced in** to read the archived chat at either end of a reference.

When your sidebar filter hides archived chats, the chat you open appears temporarily in its original position.
Search still follows your filter. Turning watched sessions on or off keeps the chat open.
If the sidebar layout is incompatible, use the chat menu to open an archive.

You can scroll through the history, copy text and code, expand tool records,
open web links and images, check usage, or branch a reply into a new chat.
With **Reference in new chat** and **Message translation**, referencing and translating work too.
File links need the side panel, so they are unavailable in an archive.
The composer stays in place. Click it to unarchive the chat and continue.
The view connects to the archived chat directly.
DSH may load older messages, images and attachments automatically, and may read or save that chat’s local draft.

Requires DeepSeek Harness Desktop or Web `>=0.3.0-rc.4 <0.3.1-0`.

Enable **View archived chats** in **Session Modular Improvement Plan**.
For a standalone installation, select the built plugin directory under **Plugins → Add plugin**.
Use one installation at a time. The shared list is included in the build.

To build this source checkout, run `pnpm --dir ../../packages/dsh-session-list install --frozen-lockfile`
and then `pnpm install --frozen-lockfile` from the plugin directory.

[Project documentation](docs/README.md)
