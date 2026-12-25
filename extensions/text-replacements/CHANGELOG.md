# Text Replacement Changelog

## [Import selected Raycast snippets into macOS] - {PR_MERGE_DATE}

- The new **Import Snippets to Text Replacements** command lets you search a Raycast JSON export and select snippets across searches.
- The list flags keyword conflicts and skips unchanged or unsupported entries before you select anything.
- You can compare the current and proposed text and approve individual overwrites before saving the batch.

## [Fix large replacement sets] - 2026-10-12

- Fix "stdout maxBuffer length exceeded" when importing or listing a large set of text replacements
- Import only active replacements, filtering deleted ones in the database query

## [Manage Text Replacements] - 2026-04-30

- Add new "Manage Text Replacements" command to search, copy, add, edit, and delete replacements
- Copy or paste any expansion directly from Raycast
- Changes sync back to System Settings automatically

## [Initial Version] - 2024-04-22
