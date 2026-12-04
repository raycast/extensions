# Changelog

## [Connection and icon preview fixes] - {PR_MERGE_DATE}

- Connect directly to the canonical IconSearch domain for account approval and authenticated search.
- Resume pending browser approval when Raycast reopens and keep valid sessions when an icon search fails.
- Reopen the approval link from Raycast if the browser tab was closed during sign-in.
- Restore previews and SVG output for affected Tabler icons, including saved favorites and recent icons.
- Remove duplicate icons from the results list.
- Show result counts and load more icons by scrolling or using the Actions menu.
- Make the inline preview more compact and show the active style in the filter dropdown.
- Validate React snippet metadata and require explicit export permission before copying or exporting icons.

## [Initial Release] - 2026-09-25

- Search more than 350,000 SVG icons across upstream icon sets.
- Browse all 355,702 icons through 229 deduplicated upstream icon sets.
- Filter results by icon set and style.
- Preview icons and copy React, SVG, Vue, Svelte, Tailwind, or URL output.
- Customize icon size and color before copying, pasting, or exporting.
- Apply common size and color presets without leaving the search results.
- Export a customized SVG and reveal it for drag and drop into design tools.
- Preserve upstream author, source, license, and usage notices in generated output.
- Keep redistribution-restricted sets searchable in preview-only mode.
- Save favorite and recent icons for faster access.
- Connect securely through IconSearch browser approval without entering an API key.
