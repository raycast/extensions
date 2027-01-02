# Obsidian Clippings

## [Windows Support, Configurable AI Providers, and Fixes] - {PR_MERGE_DATE}

- Added Windows support. Paths are built with `path.join`, and titles and sub-folders are checked against names and characters Windows reserves.
- Added a choice of summary provider: Raycast AI, the Anthropic API, the Codex CLI (with your ChatGPT sign-in), or any OpenAI-compatible endpoint (Ollama, LM Studio, OpenAI, OpenRouter…), so summaries no longer require Raycast Pro.
- Added a model picker to the form, filled with the selected provider's models and remembering the last choice.
- Replaced paragraph scraping with Mozilla Readability. Page content is now saved as Markdown with headings, lists, links, and images.
- Fixed the content checkbox: it was inverted, so checking it turned extraction off. Extraction and summarizing are now separate checkboxes.
- Fixed long articles never being summarized: the 4,096-character limit was wrongly treated as a token limit. Articles longer than the token budget are now summarized in parts.
- Fixed clippings with the same title being silently overwritten. A number is now added to the new file's name.
- Updated `@raycast/api` to 2.16 and removed unused dependencies (cheerio, dom-parser, node-fetch, node-html-markdown, remark, remark-html).

## [Initial Release] - 2023-06-01

See README.md
