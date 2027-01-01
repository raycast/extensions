# Tokenizer Changelog

## [Fix token counting on startup] - {PR_MERGE_DATE}

- Fixed a startup crash when counting tokens in selected text or clipboard contents.

## [Initial Version] - 2025-08-07

- Add "Count Tokens in Selection" command
- Add "Count Tokens from Clipboard" command  
- Support for o3, o3-mini, o4-mini, GPT-4.1, GPT-4o (o200k_base), GPT-3.5/4 (cl100k_base), and GPT-3 (p50k_base) encodings
- Clean toast notifications with token count and model information
- Proper error handling for empty selections and clipboard
