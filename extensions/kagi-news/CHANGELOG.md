# Kagi News Changelog

## [1.6] - {PR_MERGE_DATE}

- Added two Headlines widgets (Headlines and Headlines 2) showing today's top stories for a category of your choice (World and France by default), configurable in each widget's settings
- Added the Coming Up category to Daily News: upcoming events grouped by date, each linking to the stories covering it
- Added "Other Angles" and "Previous Story" sections to the article view, to follow the same event across categories and the earlier coverage of a topic (both can be toggled in the settings)
- Refreshed the interface for consistency across both commands (icons, tags and detail views)
- Optimized loading with one fewer network request in Daily News, the Headlines widgets and the AI category tool, and simplified the code shared by Daily News and Time Travel
- Rewrote the descriptions of the article section settings using Kagi News' own section names
- Switched to the new news.kagi.com API address and updated Raycast dependencies

## [1.5] - 2026-09-21

- Added AI Extension support: ask Kagi News questions directly from Raycast AI (@Kagi News), browsing a category or searching across all dates in natural language
- Added a favorites system to Time Travel, now synced with Daily News
- Added a "Hide/Show Sources" action (⌘⇧S on macOS, Ctrl+Shift+S on Windows) in the article view to free up reading space
- Fixed favorites and the selected category losing track over time, caused by relying on an identifier that changed with each new batch instead of a stable one
- Fixed a brief error flash when loading a new date in Time Travel
- Noted in the Language setting that Kagi has temporarily paused News translations

## [1.4] - 2026-03-25

- Added the Chaos Index Scale and analysis as a category (Cmd+P menu)  
- Updated the favorites icons UI using Raycast natives  
- Fixed the issue preventing users from adding Today in History to favorites  
- Fixed the absence of Today in History in the time travel command  

## [1.3] - 2026-03-06

- Migrated to the new API, which Kagi News is now focusing on, so no more use of the static JSON files
- Added a new 'Time Travel' command to access Kagi News archives for a specific date, thanks to the new API
- New favorite system for the 'Daily News' command to pin your categories of interest at the top of the Cmd+P menu
- Revamped the listed sources with minimalist, clickable numbered superscript references that link directly to each source
- Added the missing Simplified Chinese language 
- Renamed the "On this Day" section to "Today in History", as it appears on the official website 

## [1.2] - 2025-12-05

- Added over 15 new sections (now totaling more than 30) for display, which can be toggled in the settings
- Reordered the available display sections in the settings alphabetically  
- Updated the sources panel on the right to display all available sources, regardless of the number of sections shown, and organized them alphabetically for easier access
- Included the number of publishers and articles used at the top of the right panel
- Renamed the "Talking Points" section to "Highlights", as it appears on the official website

## [1.1] - 2025-10-31

- Optional display sections: toggle visibility of Images (primary and secondary), Talking Points, Perspectives, Historical Background, Technical Details, Industry Impact, Timeline, and International Reactions (Summary is always displayed)
- Primary image displays between the article title and summary
- Smart source extraction: metadata panel now shows sources from visible sections (more sections displayed = more sources)

## [1.0] - 2025-10-30

- Browse curated news articles from Kagi News across 80+ categories
- Article detail view with summary, talking points, and "Did You Know" facts
- Referenced sources panel with clickable links
- OnThisDay category showing historical events and notable people
- Language support for 25+ languages
- Category selection with automatic state persistence