# Hugeicons UI

Search, preview, bookmark, and retrieve icons from [Hugeicons](https://hugeicons.com) directly in Raycast.

The extension works in two modes:

- Free mode: browse the bundled free Hugeicons catalog with no setup
- Pro mode: add your Hugeicons Universal License Token to unlock the full Pro library and all styles

## Features

- Search Hugeicons by name, tag, or category with relevance-sorted results
- Use the built-in free icon catalog without an API key
- Unlock the full Hugeicons Pro catalog automatically when a license key is present
- Cache search responses and SVG previews for faster repeat lookups
- Revisit recent searches directly from the style dropdown
- Preview icons with configurable colors, grid sizes, and primary actions
- Inspect all available styles grouped by family with duplicate visual variants merged
- Copy icons as SVG, React JSX, Vue SFC, or Svelte components
- Download SVGs or PNGs on macOS, and copy PNGs to the clipboard
- Bookmark icons into folders and manage them from dedicated commands
- Mention `@Hugeicons UI` in Raycast AI to search, inspect styles, or request code

## Setup

This extension does not require a key for free icons.

Add a Hugeicons API key (Universal License Token) only if you want Pro access.

1. Go to [hugeicons.com](https://hugeicons.com) and sign in to your account
2. Navigate to Profile > License
3. Copy your Universal License Key
4. Open Raycast extension settings for Hugeicons UI and paste the key into `Hugeicons API Key`

## Commands

| Command                | Description                                                        |
| ---------------------- | ------------------------------------------------------------------ |
| Browse Hugeicons       | Search and preview icons from Hugeicons                            |
| View Bookmarks         | Browse and manage bookmarked icons                                 |
| Configure Settings     | Configure grid size, colors, primary actions, and bookmark folders |
| Create Bookmark Folder | Create a new bookmark folder                                       |

## Widget

**Bookmarked Icons** puts the icons you bookmark on the Raycast widget row, newest first, so the ones you use most are a click away.

- **Click to copy:** clicking an icon copies it as SVG by default. Configure Widget can change that to React (JSX), PNG, Download SVG, View All Styles, or the same primary action as Browse Hugeicons.
- **More from the action panel:** Vue and Svelte components, PNG, download, the icon name, or View All Styles, which opens that icon’s styles directly.
- **Choose what it shows:** Favorites, All Bookmarks (mixed across folders, each tagged with its folder’s icon and color), or one folder by name.
- **Tiles or rows:** tiles show the icon large; rows fit more icons with their names. Half or full width shows the most.

## Raycast AI

If you use Raycast AI, you can mention `@Hugeicons UI` to:

- Search by intent or natural language, such as `@Hugeicons UI find a clean star icon for ratings`
- Inspect which styles a specific icon supports
- Request SVG, React JSX, Vue, or Svelte icon code for an exact Hugeicons icon name
