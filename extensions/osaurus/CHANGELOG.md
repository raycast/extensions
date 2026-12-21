# Osaurus Changelog

## [Osaurus 1.0, AI Tools and Download Sizes] - {PR_MERGE_DATE}

- **Works with Osaurus 1.0**: a new **Access Key** preference fixes `Osaurus returned HTTP 401`, which appears when Osaurus requires a key, as it does with Expose to Network on. The error now says where to create and enter one
- **Search History** shows your current chats again: it now reads them from Osaurus itself, because Osaurus 1.0 stopped saving them where the extension used to look. **Open All Chats in Osaurus** replaces Open Osaurus and goes to the chat list (Osaurus 1.0.9 or later)
- **AI tools**: mention `@osaurus` in Raycast AI to list your models, check whether the server is running, search Hugging Face for MLX models, download one into Osaurus, and start, stop, or restart the server
- **Search Models** shows a model's download size when Hugging Face reports one
- **Ask Osaurus** can hide the answer sidebar with ⌘⇧D
- New icon, matching the Osaurus app
- Updated dependencies

## [Initial Version] - 2026-09-27

- **Ask Osaurus**: type a question in the search bar and a local model answers it, streaming into the detail pane. Ask follow-ups in the same chat, stop an answer mid-stream, show or hide the model's thinking, and switch models from the dropdown
- **Manage Models**: see every model Osaurus has installed, with its size, quantization, context length, capabilities, and default parameters. Set the default model for Ask Osaurus, hide models you don't use, and open or quit Osaurus
- **Search Models**: search Hugging Face for MLX models, or paste a model link, and add one to Osaurus. Read a model's card, and copy or save it as Markdown
- **Search History**: search your Osaurus chats by title and message text, read a conversation, and copy or export it as Markdown in the same format Osaurus uses
- **Osaurus models in Raycast AI**: your Osaurus chat models appear as a provider in Raycast AI Chat and AI Commands
- When Osaurus isn't running, open it from the empty view or the toast; if it isn't installed, get a link to download it
