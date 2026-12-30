---
description: Learn what widgets are and how people use them in Raycast.
---

# Getting Started

Widgets bring a bit of your extension into Root Search: the pull requests waiting for review, the song that's playing, the numbers you check every morning. They're there whenever someone opens Raycast, no command needed.

## Widgets and commands

A widget is a separate kind of [entry point](../information/terminology.md#widget), next to commands and tools. It has its own entry in the manifest, its own source file, its own preferences and its own icon.

|  | Command | Widget |
| --- | --- | --- |
| Declared in | `commands[]` | `widgets[]` |
| Source file | `src/<name>.tsx` | `src/widgets/<name>.tsx` |
| Started by | The user running it | Raycast, when the widget is shown or refreshed |
| User interface | Any [view](../api-reference/user-interface/README.md) | One of seven [templates](../api-reference/widget.md) |
| Layout | Owned by the extension | Owned by Raycast; the user picks the size |
| `environment.launchType` | `UserInitiated` or `Background` | Always `Background` |

A widget doesn't draw arbitrary UI. It returns one template (`Widget.Charts`, `Widget.Gauges`, `Widget.List`, `Widget.Media`, `Widget.Stats`, `Widget.Status` or `Widget.Timer`) and supplies the data and actions. Raycast lays the card out for each size. Most of Raycast's built-in widgets use the same templates.

Widgets can use the rest of the API as usual: [preferences](../api-reference/preferences.md), [storage](../api-reference/storage.md), the [cache](../api-reference/cache.md), [OAuth](../api-reference/oauth.md), [`ActionPanel`](../api-reference/user-interface/action-panel.md) and [`launchCommand`](../api-reference/command.md#launchcommand). A few things work differently because widgets run without the user starting them; see [Lifecycle](./lifecycle.md).

## Where widgets appear

Widgets sit in a single row at the top of Root Search, above the results. The row holds up to four widgets and disappears while the user types a search.

![Four widgets at the top of Root Search](../.gitbook/assets/widgets-root-search-2.webp)

- **Manage Widgets** is where people find, add, remove and preview widgets. It lists Raycast's built-in widgets and the widgets from every installed extension.
- **Extension settings** (Settings → Extensions) list each extension's widgets next to its commands, with a preview and the widget's [preferences](../information/manifest.md#widget-properties). Clicking the preview adds or removes the widget.
- **Hide All Widgets**, in any card's action panel, hides the row.

![Manage Widgets](../.gitbook/assets/widgets-manage.webp)

When a card is selected, Enter runs the widget's primary action, ⌘ K opens its action panel, and ⌘ 1 to ⌘ 9 open its items by position. Clicking a card runs its primary action, and clicking an item with its own actions, such as a list item, runs that item's action. Raycast adds its own actions after yours, such as Move Left, Make Larger, Configure Widget and Remove Widget.

## Sizes

The widget row is 12 units wide. Each card takes 3, 4, 6, 8, 9 or 12 units, and the row is always full:

| Units | Size | Possible when the row holds |
| --- | --- | --- |
| 3 | Quarter width | 2, 3 or 4 widgets |
| 4 | Third width | 2 or 3 widgets |
| 6 | Half width | 2 or 3 widgets |
| 8 | Two-thirds width | 2 widgets |
| 9 | Three-quarters width | 2 widgets |
| 12 | Full width | 1 widget |

The user picks the size with ⌘ + and ⌘ − (Ctrl on Windows), or by dragging the gap between two cards, and drags a card to move it. Adding or removing a widget resets the row to equal widths. Your widget can't choose or limit its size, so design it to read well at every size. The [Widget API reference](../api-reference/widget.md#sizes) lists how many items each template shows at each size. For example, a charts widget shows one chart at quarter width and four at full width, and the user pages through the rest with ⌘ ⇧ ↑ and ⌘ ⇧ ↓ (Ctrl ⇧ on Windows).

## Next steps

- [Create your first widget](./create-your-first-widget.md)
- Learn the widget [lifecycle](./lifecycle.md): loading, caching, refreshing and the rules for actions
- Browse the [Widget API reference](../api-reference/widget.md)
- Add the `widgets` entry to your [manifest](../information/manifest.md#widget-properties)
