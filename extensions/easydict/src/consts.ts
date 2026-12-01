/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { getPreferenceValues } from "@raycast/api";
import os from "os";
import path from "path";

export const myPreferences = getPreferenceValues<Preferences>();

export const EASYDICT_TMP_DIR = path.join(os.tmpdir(), "raycast-easydict");

export const userAgent =
  "Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

export const networkTimeout = 15000;

export const EASYDICT_VERSION = "3.7.0";

const GITHUB_REPO = "https://github.com/tisfeng/Raycast-Easydict";

export const FEEDBACK_URL = `${GITHUB_REPO}/issues`;

export function getReleaseTagUrl(version: string): string {
  return `${GITHUB_REPO}/releases/tag/${version}`;
}

export const RELEASE_MARKDOWN = `
## [v${EASYDICT_VERSION}]

### ✨ New Features

- Added **Search Selected Text**, which reads the selection before Raycast opens and then starts a fresh search. Pressing its hotkey on a new selection replaces a search that is still open, where re-invoking **Search Word** only brings the previous search back. With nothing selected, it reopens the last search and restores any manually chosen target language (kept for 30 minutes; cleared when you clear the search bar, or with **Clear Query Cache** when caching is enabled).
  - Thanks to [@d3faulter](https://github.com/d3faulter)!
- In **Manage Providers**, built-in dictionary and translation providers can be enabled or disabled. Changes made there override the Extension Settings checkbox for queries (marked with \`*\`); toggling back to match Extension Settings or choosing **Follow Extension Settings** clears the override, while API keys and other options stay in Extension Settings.
  - Thanks to [@RUSRUSHB](https://github.com/RUSRUSHB)!

### 🐞 Bug Fixes

- Updated \`@deeplx/core\` to fix DeepLX Translate failures.
- Fixed Baidu Translate language codes for Slovak, Malay, Slovenian, Hindi, Khmer, and Lao, and stopped sending unsupported Mongolian queries to Baidu.

---

<details>
<summary>Recent Updates [v3.6.0]</summary>

### ⚠️ Behavioral Changes

- Removed Tencent Cloud TMT translation and language detection. To translate with Tencent, add the **Tencent TokenHub** preset in **Manage Providers** and enter a separate TokenHub API key. The preset defaults to \`hy-mt2-lite\`. Previously saved Tencent translations remain available in **Favorite Words**.

### ✨ New Features

- Added **Wiktionary Dictionary**, a free dictionary that fills gaps such as English ↔ Danish. It shows available target-language translations for English words and labels English definitions when they serve as a fallback. Results can include IPA pronunciation, recorded audio, word forms, and usage examples. The setup screen now shows all three built-in dictionary switches. Wiktionary is off by default and can be enabled in the extension settings.
  - Thanks to [@d3faulter](https://github.com/d3faulter)!

</details>

---

## [v${EASYDICT_VERSION}]

### ✨ 新特性

- 新增 **Search Selected Text** 命令，会在 Raycast 获取焦点前读取选中文本并发起全新查询。在窗口未关闭时通过快捷键查询新选区，可直接替换当前结果（直接再次唤起 **Search Word** 通常只会回到上一次界面）。若当前未选中任何文本，则会重新打开上一次查询并恢复当时手动选择的目标语言（保留 30 分钟，清空搜索框时立即清除；开启查询缓存时也会随 **Clear Query Cache** 一并清除）。
  - 感谢 [@d3faulter](https://github.com/d3faulter)！
- 支持在 **Manage Providers** 中直接启用或停用内置词典与翻译服务。在此修改的状态会覆盖扩展设置中的对应开关（标签旁显示 \`*\`）；切换回与扩展设置一致或选择 **Follow Extension Settings** 即可清除覆盖，API Key 及其他选项仍保留在扩展设置中。
  - 感谢 [@RUSRUSHB](https://github.com/RUSRUSHB)！

### 🐞 修复

- 更新 \`@deeplx/core\`，修复 DeepLX 翻译失效的问题。
- 修正百度翻译对斯洛伐克语、马来语、斯洛文尼亚语、印地语、高棉语和老挝语的语种代码，并停止向百度发送不支持的蒙古语查询。

---

<details>
<summary>最近更新 [v3.6.0]</summary>

### ⚠️ 行为变更

- 移除了腾讯云机器翻译（TMT）的文本翻译和语种识别。若要使用腾讯翻译，请在 **Manage Providers** 添加 **Tencent TokenHub** 预设，并填写独立的 TokenHub API Key。默认模型为 \`hy-mt2-lite\`。此前保存的腾讯翻译仍可在 **Favorite Words** 中查看。

### ✨ 新特性

- 新增 **Wiktionary Dictionary**，无需 API 密钥，可补充英语与丹麦语等语言对的词典查询。查英语单词时会显示可用的目标语言译文，并为作为回退的英文释义加上标注。词条可包含国际音标、发音录音、词形变化和用法示例。设置界面现在会显示三个内置词典的开关。Wiktionary 默认关闭，可在扩展设置中启用。
  - 感谢 [@d3faulter](https://github.com/d3faulter)！

</details>

---
`;
