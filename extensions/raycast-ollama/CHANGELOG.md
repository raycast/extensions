# raycast-ollama Changelog

## [Fix] - {PR_MERGE_DATE}

- Fixed thinking staying on when "Thinking Effort" is None in "Global Model Settings": the form saved the value as `"false"`, which commands on global defaults sent to Ollama as `think: "false"` instead of `false`. Settings saved that way now read as None without re-saving.
- Fixed "Wrong value" on Thinking Effort None in the per-command model form, which blocked saving it.

## [Improvement] - 2026-09-28

- Added per-command model settings with global defaults fallback
- Added "Change Model" and "Change Reasoning" actions to 15 commands (accessible from root search)
- Added "Configure Command Models" command to manage all command settings at once
- Added "Set as Default Model" action in Manage Models
- Added "Global Model Settings" command with model dropdown
- Replaced generic "💾 Loading..." toast with descriptive "🔌 Connecting to Ollama..." toast at inference start
- Kept "🤔 Thinking...", "✍️ Typing...", "🧰 Tool Calling...", "👍 Done." toasts for stream phases

## [Raycast Model Provider] - 2026-09-24

- Use models from your local and remote Ollama servers directly in Raycast AI, with streamed responses, conversation history, vision, and tool calling when supported.

## [Improvement] - 2026-09-22

- [Improvement] new per-command "Auto-Replace Selected Text" preference on the commands that rewrite their input: when enabled, the generated answer replaces the selected text automatically instead of waiting for you to copy or paste it. Disabled by default, and skipped when the answer did not complete cleanly or when the input came from the clipboard rather than a selection.
- [Improvement] Command "Create Custom Command": new "Auto-Replace" option, so a custom command can replace the selected text automatically too.

## [Improvement] - 2026-09-07

- [Improvement] added "Paste in Active App" action for all commands, which pastes the answer on the active application.

## [Fix] - 2026-09-04

- Fixed model discovery timing out too quickly and showing connection failures as an empty installed-model list.
- Fixed Manage Models and Loaded Models crashing when a remote Ollama server omits a loaded model's context length.

## [Fix] - 2026-06-16

- [Fix] Command "Chat with Ollama" and "Answer" commands: fixed a bug in the thinking rendering during streaming. The thinking text could stop updating mid-generation while the stream continued and the final answer appeared. The root cause was a missing flush of the pending `textThinkingBuffer` on stream termination (`emitDone`) combined with a `else if` in the throttle path that prevented symmetric flushing of thinking and content buffers.

## [Improvement] - 2026-05-26

- Command "Chat with Ollama": new system prompt with current date and system information in the context.
- Command "Chat with Ollama": internet search using Ollama Search API. API Key Requied. Enabled by default.
- Command "Chat with Ollama": improved tool call.
- UI Improvements.

## [Improvement and Fix] - 2026-05-18

- [Improvement] The thinking process is now shown in a separate section.
- [Improvement] You can now choose the level of thinking effort.
- [Improvement] Improved rendering performance for all commands.
- [Improvement] Minor UI changes.
- [Fix] Missing Actions on empty Chat

## [Improvement] - 2026-04-06

- Added AI Extension "Web Search" and "Web Fetch". This feature requires the Ollama Web Search API Key.

## [Improvement and Fix] - 2026-02-02

- [Improvement] Command "Manage Models": added "Load Model on Memory" action, which loads the model on memory with no expiration date.
- [Improvement] Command "Manage Models" and "Loaded Models": added "Unload Model From Memory" action, which unload the model from memory.
- [Improvement] Command "Manage Models" and "Loaded Models": added "Context Length" information for loaded models.
- [Improvement] Command "Manage Models" and "Loaded Models": dates are now formatted according to user locale.
- [Improvement] Command "Manage Models" and "Loaded Models": implemented minor UI enhancements.
- [Improvement] Command "Translate": now implements the TranslateGemma prompt, featuring source and target language selection via a dropdown menu. We recommend using the TranslateGemma model for this command.
- [Fix] Fixed various bugs.

## [Improvement] - 2025-11-24

- [Improvement] New Liquid Glass Icon.
- [Improvement] Added Windows support.
- [Improvement] Adjusted shortcuts for better Raycast consistency.
- Removed experimental file feature.

## [Improvement and Fix] - 2025-05-07

- [Improvement] Implemented support for Mcp Server. README.md for more information on how to use it.
- [Improvement] On Command "Manage Models" and "Loaded Models" opening last selected server is the default choice.
- [Improvement] Implemented an empty view on Command "Manage Models" and "Loaded Models" when no models are installed or loaded.
- [Fix] Error loading models on changing models form when one or more Ollama server was unreachable.

## [Fix] - 2025-02-24

- Improved Ollama streaming processing leading to better performance when using remote Ollama server.

## [Fix] - 2025-01-26

- Corrected typos

## [Improvement] - 2025-01-02

- New Command 'Loaded Models': lists currently models loaded on memory. Data are auto updated every 3 seconds.
- Command 'Manage Models': model currently loaded in memory flagged with tag 'In Memory'.
- Command 'Manage Models': added Action 'Update Model', pull selected model from registry updating it.
- Command 'Manage Models': added Action 'Model Library', open Ollama Library Web page for listing available models.
- Command 'Chat with Ollama': modified copy keybinds to 'cmd+shift+c' from 'cmd+c'.

## [Improvement and BugFix] - 2024-08-05

- [Improvement] New action "Continue as Chat" on single shot commands allow continuing conversation on "Chat with Ollama".
- [BugFix] Custom commands created before "2024-06-03" update, or with incorrect parameters now display error message instead of crashing.
- [BugFix] Typo fixed on "Make Longer" command.

## [BugFix] - 2024-06-30

- Fixed typo on error code 'Raycast Browser Extensions Needed for This Feature'.

## [BugFix] - 2024-06-20

- Fixed Error `keep alive, error missing unit in duration` on **Command 'Create Custom Command'**.

## [BugFix] - 2024-06-19

- Fixed Error `keep alive, error missing unit in duration`: unit is now required for negative or zero duration time. Use -1s for persistent model on memory or 0s for free up memory immediately.

## [Improvement] - 2024-06-03

- **Command 'Manage Models'**: Support for multiple configured Ollama Server, manage and use models from different server.
- **Command 'Custom Command'**: changed prompt format to the [Raycast Prompt Explorer](https://prompts.ray.so/) one. More details on supported tag on the _README.md_. **_WARNING_**: This change combined with allowing multiple Ollama server feature break all configured custom command so all custom commands need to be reconfigured.
- **Command 'Summarize Website'**: New command that summarize the content of the current web browser tab. For this feature [Raycast Browser Extentision](https://www.raycast.com/browser-extension) is required.
- **Command 'Chat with Ollama'**: Improved UI, combine models from different Ollama Server and use browser content on prompt with [Raycast Browser Extentision](https://www.raycast.com/browser-extension).
- Added support for _keep_alive_, you can now chose how many minutes the model must stay on memory.

## [BugFix] - 2024-03-12

- [@almoce] Fixed missing first word in answer on `Chat with Ollama`.

## [Improvement and BugFix] - 2024-03-02

- [Improvement] [@AlexMcDermott] Screenshot on Clipboard can now be used on `Chat with Ollama` and `Describe Content of Image`.
- [BugFix] Fixed error causing ModelView not showing if model was not configured.

## [BugFix] - 2024-01-24

- Fixed `Cannot read properties of undefined (reading 'split')` caused by API route '/api/show' responding with empty 'parameters' value for some models.

## [BugFix] - 2024-01-12

- **Command 'Improve Writing'**: fixed error 'Preferred model is not configured in LocalStorage'.
- Fixed typo on error code 'Prefered model is not configured in LocalStorage'.

## [Improvement] - 2024-01-11

- **Command 'Translate'**: now is required to specify the destination language.

## [BugFix] - 2024-01-02

- **Command 'Manage Models'**: fixed bug that cause error `ollama-models | TypeError: Cannot read properties of undefined (reading 'split')` when model show information was undefined.
- **Command 'Chat With Ollama'**: fixed bug that cause error `ollama-chat | SyntaxError: Expected ',' or '}' after property value in JSON at position 97` when Ollama chat api response with an unformatted JSON response.
- **Command 'Manage Models'**: fixed bug that cause error `ollama-models | SyntaxError: Unexpected non-whitespace character after JSON at position 30` when Ollama pull api response with an unformatted JSON response.

## [Improvement and BugFix] - 2023-12-20

- [Improvement] **Command 'Chat With Ollama'**: implemented the new Ollama chat feature, for use this command is now required at least Ollama v0.1.14.
- [Improvement] **Command 'Chat With Ollama'**: new tag `/image` permit to add an image from clipboard or more than one from Finder selection on the prompt. At least Ollama v0.1.15 and one multimodal model installed are required. Only PNG or JPG image are supported.
- [Improvement] **Command 'Chat With Ollama'**: new extention setting "Chat Memory Messages" permit to chose how many messages use as memory. By default it use the last 20 messages.
- [Improvement] **Command 'Chat With Ollama'**: used tags and documents are now showed on metadata section.
- [Improvement] **New Command 'Describe Content of Image'**: describe the content of the image on the clipboard or from Finder selection on the prompt. At least Ollama v0.1.15 and one multimodal model installed are required. Only PNG or JPG image are supported.
- [Improvement] **New Command 'Get Text From Image'**: extract the text from the image on the clipboard or more than one from Finder selection on the prompt. At least Ollama v0.1.15 and one multimodal model installed are required. Only PNG or JPG image are supported.
- [Improvement] **Command 'Custom Command'**: implemented system prompt override and image selection. For image at least Ollama v0.1.15 and one multimodal model installed are required.
- [Improvement] **Command 'Create Custom Command'**: implemented the new features of 'Custom Command'.
- [Improvement] **Command 'Manage Models'**: show more information about installed models.
- [Improvement] Extention setting 'Show Inference Statistics' moved to Actions, use `CMD+Y` to toggle on and off.
- [BugFix] At Command startup it now verify if preferred model is installed, if not it prompt you to chose a new one.

## [Fixed spelling error in extension description] - 2023-12-07

## [Improvement] - 2023-11-30

- [Improvement] Query you pdf or text based file with Ollama. More information on how to use is on README.md.
- [Improvement] On Command 'Manage Models' is now possible to view all Modelfile parameters. If a specific parameter isn't set on Modelfile it display the default value.

## [BugFix] - 2023-11-5

- [BugFix] Fixed error `ModelsOnRegistry.lengh undefined`.
- [BugFix] Fixed error `SyntaxError: Unexpected end of JSON input` caused by Ollama Generate API response no longer providing `sample_count` and `sample_duration` fields.

## [Improvement] - 2023-10-21

- [Improvement] New Preference 'Input Source' permit to chose input between 'Selected Text' or 'Clipboard'. Default to 'Selected Text'.
- [Improvement] New Preference 'Enable Input Source Fallback' if enabled fallback to the other input source if main input is empty. Disabled by default.

## [Improvement and BugFix] - 2023-09-18

- [Improvement] Moved Model preferences to LocalStorage.
- [Improvement] Is now possible to modify model on the go throw cmd + m shortcut.
- [Improvement] Ollama Host is now configurable throw Preferences.
- [Improvement] Metrics metadata now available on Chat Command. New metrics available: token/s, load_duration, sample_count, sample_duration.
- [BugFix] Reduced re-rendering on models downloading.
- Following command no longer available: ollama-ask, ollama-custom-ask, ollama-custom-chat.

## [Improvement] - 2023-08-15

- New command **Chat with Ollama**: an interactive chat (request / response) with possibility to save multiple conversation and resume them.
- New command **Create Custom Command**: an easy way for create custom commands with quicklinks.
- New command **Manage Models**: where you can view installed models, delete them and install new ones.

## [Improvement and BugFix] - 2023-08-12

- No longer needed custom MODFILEs.
- Model no longer restricted to orca and llama. Now can be selected all available Ollama model.
- Initial implementation of embeddings on code.
- Resolved bug causing Metadata not showing up.

## [Improvement] - 2023-08-11

- Added llama2:70b model. Thanks to [suhaildawood](https://github.com/suhaildawood).

## [Improvement and BugFix] - 2023-08-7

- Updated README.md with more information.
- Changed localhost with 127.0.0.1 it seems more reliable.

## [Improvement] - 2023-07-31

- New Command 'Ask Ollama with Custom Prompt' permits to use ask Ollama using a custom prompt. Use it with Quicklinks to create a custom Command.
- New Command 'Custom Command' permits the creation of a custom command for performing a task on selected text. Use it with Quicklinks to create a custom Command.
- Code improvement.

## [Improvement] - 2023-07-30

- Command 'Ask Ollama' no longer use fallback for text, replaced with query.
- Inference statistics are disabled by default and can be enabled from extension preferences.
- Text is displayed in real-time.

## [Code Improvement and BugFix] - 2023-07-29

- [BugFix] Fixed custom model file path and base model name for llama2.
- [Code Improvement] Better error handling.
- [Code Improvement] Added JSDoc documentation.
- [Code Improvement] Errors, Types, and Ollama functions moved out from main.tsx file.

## [Initial Version] - 2023-07-28
