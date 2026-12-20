# View archived chats

[简体中文](README.zh.md)

Show archived chats in the sidebar and choose **View archived chat** from a chat’s menu, or click the eye icon.
The chat stays archived and your current draft stays in place.

With the workspace switcher, show archived chats in session search or the workspace tree.
Click a result or use the arrow keys and Enter.
With **Reference in new chat**, follow ↙ or **↗ Referenced in** to read the archived chat at either end of a reference.

In the default reader, press ⌘F or Ctrl+F to filter loaded messages and Esc to close.
Long chats open at the most recent page. Load earlier messages at the top to extend the search.
Expand tool records to see past arguments and output.
Attachments appear as labels. Text containing image syntax stays literal so the reader never fetches images.

Choose **Native preview** to see the archived chat with DSH’s own message groups and tool cards.
The preview connects to the actual archived chat and hides the composer and branching controls.
DSH may load images or read and save that chat’s local draft.
Use **Back to reader** or ⌘F / Ctrl+F to return to the pages loaded in the default reader.

Requires DeepSeek Harness Desktop or Web `>=0.3.0-rc.4 <0.3.1-0`.

Enable **View archived chats** in **Session Modular Improvement Plan**.
For a standalone installation, run `pnpm install --frozen-lockfile` in this directory
and select it under **Plugins → Add plugin**.
Use one installation at a time.

[Project documentation](docs/README.md)
