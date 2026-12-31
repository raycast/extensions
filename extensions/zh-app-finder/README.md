# Chinese App Finder · 中文找应用

Type what an app does in Chinese, even if its name is in English. Search by pinyin or initials, browse categories, or pin your own keywords. The interface is in Simplified Chinese. Local search works without a subscription, account with a model provider, or API key.

## Find and launch apps

1. Open **Search Apps in Chinese** (keyword `zhapp`). Try `计算器`, `jisuanqi`, or `jsq` to find Calculator. Results depend on installed apps.
2. Press Return to launch an app or ⌘ I to inspect its description, keywords, source, and path.
3. Press ⌘ ⇧ K to pin a keyword. Exact matches take priority over all other results. Use ⌘ K → **管理自定义映射** to edit or delete mappings. If an app moves, add the keyword to the new target and confirm.

![Illustration of a Chinese search for network debugging tools](media/search.png)

*Illustrative example. Results depend on installed apps.*

## Refresh and privacy

**Update App Index** (`zhup` or ⌘ R in the list) refreshes the local index. It reads application bundle metadata from standard app folders, Raycast's app list, and Spotlight application results in your home folder. It does not read document contents. Search text and pinned keywords stay local.

- **识别服务** selects the optional classification service. Raycast AI requires AI access. Choose **本地词库** for offline use. Manual recognition previews the destination and count before sending. Cancel to keep just the local refresh. Search for `待识别` to review eligible apps. Use ⌘ K → **禁止 AI 识别此应用** to exclude a filename.
- **本机 Ollama** uses a running local Ollama server on port 11434. Enter the name of an installed model (default `qwen2.5:7b`). **自定义 AI** requires a full Chat Completions URL and model name. Use HTTPS except on loopback. Enter a provider key in the password field if required. Clear or replace it when changing providers.
- **后台识别** is off by default. If enabled with automatic updates and Raycast Background Refresh, newly discovered eligible names are sent without a prompt at the selected interval (default 10 minutes). Providers receive application filenames, numeric IDs, and classification instructions. Their data policies and usage charges apply.
- ⌘ K → **清除本地索引** removes cached metadata and AI results. Manual mappings and exclusions persist. No analytics are collected.

The extension limits Raycast AI to 10 requests per rolling minute and 100 per rolling hour. Unprocessed apps remain eligible. Run the update again later to review them, or allow background recognition to retry eligible new apps. Only timestamps are stored for these limits.

## 中文使用说明

在 Raycast 搜索 **zhapp**，输入中文用途、拼音或首字母，按回车启动。选中应用后按 **⌘ ⇧ K** 添加置顶关键词。映射仅由你手动修改，清除索引也会保留。

按 **⌘ R** 刷新索引。可在 Raycast 设置 → Extensions → Chinese App Finder 选择识别服务。选择「本地词库」即可离线使用。手动识别前会提示接收方和数量，取消仍会保留本地刷新结果。后台识别默认关闭，开启后会自动将符合条件的新应用文件名发送给所选服务，可能消耗模型额度。
