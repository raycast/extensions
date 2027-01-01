# Widget

Widgets put your extension's information in Raycast's Root Search. A widget returns one of seven templates, and Raycast lays it out for the size the user picks:

| Template | Use it for |
| --- | --- |
| [`Widget.Charts`](#widget.charts) | Small line charts, such as prices or usage over time |
| [`Widget.Gauges`](#widget.gauges) | Values from 0 to 1 drawn as rings or dials, such as battery levels or quotas |
| [`Widget.List`](#widget.list) | A short list of items, such as pull requests, issues or notes |
| [`Widget.Media`](#widget.media) | What's playing, with playback progress and controls |
| [`Widget.Stats`](#widget.stats) | A few numbers, optionally with rings |
| [`Widget.Status`](#widget.status) | A single status, such as "All systems operational" |
| [`Widget.Timer`](#widget.timer) | A countdown or a stopwatch that Raycast keeps ticking |

![Credits, pull request and stock widgets in Root Search](../.gitbook/assets/widgets-root-search-1.webp)

![Now playing, schedule, reminders and weather widgets in Root Search](../.gitbook/assets/widgets-root-search-2.webp)

To add a widget to your extension, declare it in the [manifest](../information/manifest.md#widget-properties) and follow [Create Your First Widget](../widgets/create-your-first-widget.md). [Lifecycle](../widgets/lifecycle.md) explains when widgets run and the rules for loading, actions and sign-in.

## Shared props

Every template takes `isLoading` and `actions`:

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| isLoading<mark style="color:red;">\*</mark> | Whether the widget is still loading. The first render with `false` completes the run. See [Loading](../widgets/lifecycle.md#loading). | `boolean` | - |
| actions | The card's actions. The first one is the primary action, which runs on Enter or a click on the card, except on a page showing a single item that has actions (see [Item actions](#item-actions)). See [Actions](../widgets/lifecycle.md#actions). | [`ActionPanel`](./user-interface/action-panel.md) | - |

Templates don't take a card title or icon. The card shows the widget's `title` from the [manifest](../information/manifest.md#widget-properties) while loading, when it's empty and when it fails. The manifest `icon` appears in the corner of empty and failed cards, and of `Widget.Status` cards.

Raycast adds its own actions after yours, such as Move Left, Make Larger, Configure Widget and Remove Widget.

## Item actions

Items in `Widget.Charts`, `Widget.Gauges`, `Widget.List` and `Widget.Stats` can have their own actions. Give the item an `id` that's stable and unique on the card, and pass an [`ActionPanel`](./user-interface/action-panel.md) to its `actions` prop. An item with actions but no `id`, or two items with the same `id`, fail the render.

- When a page shows a single item that has actions, Enter and ⌘ K lead with that item's actions. Otherwise Enter runs the card's first action.
- Clicking an item that has actions runs its first action, at any width.
- While the card is selected, ⌘ 1 to ⌘ 9 run the first action of the visible items by position. Items without actions keep their place but get no number.

## Empty states

When a card has nothing to show, such as a list with no items or a player with nothing playing, it shows its [`Widget.EmptyState`](#widget.emptystate). Without one, it shows the widget's name with "Nothing here yet".

Use the empty state for signed-out and error states too, and change its text instead of switching to another template. The card keeps its actions, so you can offer a way to sign in or retry. Every template takes an empty state except [`Widget.Status`](#widget.status), whose title and subtitle are already its content.

Render the empty state unconditionally. Raycast only shows it when the card is empty, not while it's still loading its first data.

## Sizes

Cards are 3, 4, 6, 8, 9 or 12 units wide, in a 12-unit row:

| Units | Size |
| --- | --- |
| 3 | Quarter width |
| 4 | Third width |
| 6 | Half width |
| 8 | Two-thirds width |
| 9 | Three-quarters width |
| 12 | Full width |

Users choose the size; widgets can't. When a template has more items than fit, the user pages through them with ⌘ ⇧ ↑ and ⌘ ⇧ ↓ (Ctrl ⇧ on Windows), up to four pages. Narrow cards leave the remaining items out, so put the most important ones first.

| Template | Items per page, from quarter to full width |
| --- | --- |
| [`Widget.Charts`](#widget.charts) | 1 at quarter and third width, 2 at half and two-thirds, 3 at three-quarters, 4 at full width |
| [`Widget.Gauges`](#widget.gauges) | 1 at quarter width, 2 at third, 3 at half, 4 from two-thirds width |
| [`Widget.List`](#widget.list), `tiles` | 1 at quarter and third width, 2 at half and two-thirds, 3 at three-quarters, 4 at full width |
| [`Widget.List`](#widget.list), `rows` | 3 up to third width, 6 at half and two-thirds, 9 from three-quarters width |
| [`Widget.Stats`](#widget.stats) | 1 at quarter and third width, 2 at half, 3 at two-thirds and three-quarters, 4 at full width |

## Limits

Raycast fixes common mistakes instead of failing the whole widget, and logs a warning in the `npm run dev` console:

| Mistake | What happens |
| --- | --- |
| More than 12 items, charts, gauges or stats | The first 12 are shown. |
| `NaN` or `Infinity` in a chart's points | They're left out, and the line joins the points around them. Use `null` for a gap that breaks the line. |
| More than 120 numbers in a chart's points | The last 120 valid numbers are drawn. Timed points are thinned out across their time instead, without a warning. |
| Points past a chart's `min` or `max` | They're drawn at that edge. |
| A chart's `min` not below its `max`, or `start` not before its `end` | Both are left out. |
| A chart's `start` or `end` with plain numbers | They're left out: they only apply to timed points. |
| A chart's `referenceLine` outside its `min` and `max` | It's left out. |
| A `fraction` below 0 or above 1 | It's drawn at the nearest end. For 62%, pass `0.62`. |
| A `NaN` gauge `fraction` | It's left out, as if there were no reading. |

Other mistakes, such as a missing required prop, fail the render. The card's **Show Widget Error** action then shows what's wrong.

## API Reference

### Widget.Charts

Small line charts side by side. Each chart has a line of text, with its title and accessories, above a line through its points. A card with a single chart draws its line edge to edge.

By default, a chart's line runs from its lowest point at the bottom to its highest at the top, and from its first point on the left to its last on the right:

- **Value range**: set `min` and `max` to fix the values at the bottom and top, such as 0 and 100 for a percentage, so 9% draws a low line instead of filling the chart. Set just one when the other has no natural limit, such as `min={0}` for a latency.
- **Readings over time**: give the points as [`Widget.Charts.Point`](#widget.charts.point)s to place each reading at its time instead of spacing them evenly, so a burst of readings takes only its share of the width. Set `start` and `end` to fix the time at each edge, such as the last hour or today: readings outside them are left out, and the line stops where the readings do.
- **Gaps**: a `null` value, among numbers or as a point's `value`, breaks the line until the next reading, such as while a sensor was offline. Leave a reading out instead to join the line across it.
- **Reference line**: set `referenceLine` to draw a faint dashed line at a value such as a goal, a limit or yesterday's close, and say what it is in an accessory, such as `"goal 8,000"`.

Add up to 12 [`Widget.Charts.Item`](#widget.charts.item) children. Each chart can have [its own actions](#item-actions). Raycast never picks a color based on the values, so color rising and falling lines yourself.

#### Example

```typescript
import { Action, ActionPanel, Color, Widget } from "@raycast/api";

const stocks = [
  { symbol: "AAPL", price: "$231.40", change: "+1.2%", up: true, closes: [224, 226, 225, 229, 231] },
  { symbol: "MSFT", price: "$418.02", change: "-0.4%", up: false, closes: [421, 420, 419, 417, 418] },
];

export default function Stocks() {
  return (
    <Widget.Charts
      isLoading={false}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Portfolio" url="https://example.com/portfolio" />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No stocks" subtitle="Add stocks to your watchlist" />
      {stocks.map((stock) => {
        const color = stock.up ? Color.Green : Color.Red;
        return (
          <Widget.Charts.Item
            key={stock.symbol}
            id={stock.symbol}
            title={stock.symbol}
            accessories={[{ text: stock.price }, { text: { value: stock.change, color } }]}
            color={color}
            points={stock.closes}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Quote" url={`https://example.com/quote/${stock.symbol}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Charts>
  );
}
```

#### Ranges, readings over time, gaps and reference lines

```typescript
import { Color, Widget } from "@raycast/api";

const MINUTE = 60 * 1000;

export default function Service() {
  const now = Date.now();
  // Readings as they came in: rarely while quiet, more often during a spike, and none while the service was unreachable.
  const latency = [
    { time: now - 55 * MINUTE, value: 180 },
    { time: now - 40 * MINUTE, value: 210 },
    { time: now - 30 * MINUTE, value: null },
    { time: now - 20 * MINUTE, value: 190 },
    { time: now - 3 * MINUTE, value: 420 },
    { time: now - 2 * MINUTE, value: 380 },
    { time: now - 1 * MINUTE, value: 205 },
  ];
  return (
    <Widget.Charts isLoading={false}>
      <Widget.Charts.Item
        title="CPU"
        accessories={[{ text: "9%" }]}
        color={Color.Blue}
        points={[6, 8, 7, 12, 9, 8, 9]}
        min={0}
        max={100}
      />
      <Widget.Charts.Item
        title="API p95"
        accessories={[{ text: "205 ms" }, { text: "SLO 300" }]}
        color={Color.Magenta}
        points={latency}
        min={0}
        referenceLine={300}
        start={now - 60 * MINUTE}
        end={now}
      />
    </Widget.Charts>
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| actions | See [Shared props](#shared-props). | [`ActionPanel`](./user-interface/action-panel.md) | - |
| children | Up to 12 charts, and an optional empty state. | [`Widget.Charts.Item`](#widget.charts.item) or [`Widget.EmptyState`](#widget.emptystate) | - |

### Widget.Charts.Item

One chart in a [`Widget.Charts`](#widget.charts).

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | What the chart shows, at the start of its line of text. It's the first thing to be cut short on narrow cards. | `string` | - |
| points<mark style="color:red;">\*</mark> | The values to plot. Numbers are spaced evenly, oldest first, and only the last 120 are drawn. [Points](#widget.charts.point) are placed at their time, and past 120 they're thinned out across their time, keeping each stretch's lowest and highest. A `null` value is a gap, which breaks the line until the next reading. With fewer than two readings, the chart shows its text without a line. | `(number \| null)[]` or [`Widget.Charts.Point`](#widget.charts.point)`[]` | - |
| id | A stable, unique identifier for the chart. Required when the chart has `actions`. Don't use the array index. | `string` | - |
| accessories | Text or icons at the end of the line of text, such as a price and its change. | [`Widget.Accessory`](#widget.accessory)`[]` | - |
| color | The line's color. | [`Color.ColorLike`](./user-interface/colors.md#color.colorlike) | Secondary text color |
| min | The value at the bottom of the chart, such as `0` for a percentage or a latency. Points below it are drawn at the bottom. Must be below `max`. | `number` | Lowest point |
| max | The value at the top of the chart, such as `100` for a percentage. Points above it are drawn at the top. | `number` | Highest point |
| referenceLine | A faint dashed line across the chart at this value, such as a goal, a limit or yesterday's close. Without `min` or `max`, the chart's range stretches to include it. Outside them, it's left out. | `number` | - |
| start | The time at the left edge, such as an hour ago or midnight. Points before it are left out, and the line comes in from the edge. Only with [points](#widget.charts.point). Must be before `end`. | `Date` or `number` | First point's time |
| end | The time at the right edge, such as now, so readings that stopped coming show as a gap. Points after it are left out. Only with [points](#widget.charts.point). | `Date` or `number` | Last point's time |
| actions | The chart's own actions. See [Item actions](#item-actions). | [`ActionPanel`](./user-interface/action-panel.md) | - |

Times given as a `number`, in `start`, `end` and a [point](#widget.charts.point)'s `time`, are timestamps in milliseconds since the Unix epoch, such as `Date.now()`.

### Widget.Gauges

Values from 0 to 1 drawn as rings or dials, such as battery levels, disk usage or quotas.

`variant` sets how every gauge on the card is drawn. What appears where depends on it, so each gauge always says what it is:

| Variant | On the card | In the tooltip |
| --- | --- | --- |
| `ring` (default), with an `icon` | The icon inside the ring, then the value and `subtitle`. With neither a value nor a `subtitle`, `title` instead | `title` when it's not on the card, then `tooltip` |
| `ring`, without an `icon` | The value and `title` | `subtitle`, then `tooltip` |
| `dial` | The value inside the arc, `title` below it | `subtitle`, then `tooltip` |

Dials leave room for about five characters of value, such as `71°C` or `~50G`. Put longer detail in the `subtitle`.

#### Example

```typescript
import { Color, Widget } from "@raycast/api";

export default function System() {
  return (
    <Widget.Gauges isLoading={false} variant={Widget.Gauges.Variant.Dial}>
      <Widget.Gauges.Item title="CPU" subtitle="12% user, 22% system" fraction={0.34} />
      <Widget.Gauges.Item title="Temperature" value="71°C" fraction={0.71} color={Color.Orange} />
      <Widget.Gauges.Item title="Disk" subtitle="49 GB free of 700 GB" value="~50G" fraction={0.93} color={Color.Red} />
      <Widget.Gauges.Item title="GPU" value="40%" fraction={0.4} isStale tooltip="Last read 15 minutes ago" />
    </Widget.Gauges>
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| actions | See [Shared props](#shared-props). | [`ActionPanel`](./user-interface/action-panel.md) | - |
| variant | How every gauge on the card is drawn. | [`Widget.Gauges.Variant`](#widget.gauges.variant) or `"ring"` or `"dial"` | `"ring"` |
| children | Up to 12 gauges, and an optional empty state. | [`Widget.Gauges.Item`](#widget.gauges.item) or [`Widget.EmptyState`](#widget.emptystate) | - |

### Widget.Gauges.Item

One gauge in a [`Widget.Gauges`](#widget.gauges).

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | What the gauge measures. | `string` | - |
| id | A stable, unique identifier for the gauge. Required when the gauge has `actions`. Don't use the array index. | `string` | - |
| subtitle | Secondary text, such as the time remaining. | `string` | - |
| fraction | How full the gauge is, from 0 to 1. Omit it when there's no reading. | `number` | - |
| value | The reading as shown, such as `"62°C"` or `"58 / 100"`. | `string` | `fraction` as a rounded percentage |
| icon | Drawn inside a ring. Dials don't show it. Use the image's `tintColor` to color it. | [`Image.ImageLike`](./user-interface/icons-and-images.md#image.imagelike) | - |
| color | The gauge's color. Raycast never picks one based on the value, so color warnings yourself. | [`Color.ColorLike`](./user-interface/colors.md#color.colorlike) | Primary text color |
| isStale | Whether the reading is out of date, such as the last one kept after a refresh failed. The gauge and its value fade. | `boolean` | `false` |
| tooltip | Shown when the gauge is hovered, such as how old a stale reading is. | `string` | - |
| actions | The gauge's own actions. See [Item actions](#item-actions). | [`ActionPanel`](./user-interface/action-panel.md) | - |

### Widget.List

Up to 12 items, laid out as tiles or rows. Each item can have its own actions.

`layout` chooses how items are laid out:

- **`tiles` (default):** items side by side, from one at quarter width to four at full width. Each shows its icon, subtitle and accessories above its title.
- **`rows`:** one line per item, in columns of three rows, with the accessories at the end of each line.

Enter, a click and ⌘ 1 to ⌘ 9 run an item's actions as [Item actions](#item-actions) describes.

#### Example

{% tabs %}

{% tab title="Pull Requests.tsx" %}

```typescript
import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";

const pullRequests = [
  { id: "1287", title: "Add widget docs", repository: "raycast/extensions", updated: "2h ago" },
  { id: "1290", title: "Fix flaky snapshot test", repository: "raycast/utils", updated: "1d ago" },
];

export default function PullRequests() {
  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Pull Requests" url="https://github.com/pulls" />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No open pull requests" subtitle="You're all caught up" />
      {pullRequests.map((pr) => (
        <Widget.List.Item
          key={pr.id}
          id={pr.id}
          title={pr.title}
          subtitle={pr.repository}
          icon={{ value: { source: Icon.CircleFilled, tintColor: Color.Green }, tooltip: "Open" }}
          accessories={[{ text: `#${pr.id}` }, { icon: Icon.Clock, tooltip: `Updated ${pr.updated}` }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={`https://github.com/${pr.repository}/pull/${pr.id}`} />
              <Action.CopyToClipboard title="Copy Number" content={pr.id} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
```

{% endtab %}

{% tab title="Watchlist.tsx" %}

```typescript
import { Action, ActionPanel, Color, LaunchType, Widget, launchCommand } from "@raycast/api";

const stocks = [
  { symbol: "AAPL", price: "$231.40", change: "+1.2%", color: Color.Green },
  { symbol: "MSFT", price: "$418.02", change: "-0.4%", color: Color.Red },
  { symbol: "NVDA", price: "$124.66", change: "+2.8%", color: Color.Green },
];

export default function Watchlist() {
  return (
    <Widget.List
      isLoading={false}
      actions={
        <ActionPanel>
          <Action
            title="Open Watchlist"
            onAction={() => launchCommand({ name: "watchlist", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    >
      {stocks.map((stock) => (
        <Widget.List.Item
          key={stock.symbol}
          title={stock.symbol}
          subtitle={stock.price}
          accessories={[{ text: { value: stock.change, color: stock.color } }]}
        />
      ))}
    </Widget.List>
  );
}
```

{% endtab %}

{% endtabs %}

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| actions | See [Shared props](#shared-props). | [`ActionPanel`](./user-interface/action-panel.md) | - |
| layout | How items are laid out. | [`Widget.List.Layout`](#widget.list.layout) or `"tiles"` or `"rows"` | `"tiles"` |
| children | Up to 12 items, and an optional empty state. | [`Widget.List.Item`](#widget.list.item) or [`Widget.EmptyState`](#widget.emptystate) | - |

### Widget.List.Item

An item in a [`Widget.List`](#widget.list), similar to a [`List.Item`](./user-interface/list.md#list.item).

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | The item's title. | `string` | - |
| id | A stable, unique identifier for the item. Required when the item has `actions`. Don't use the array index. | `string` | - |
| subtitle | Secondary text: above the title in `tiles`, after it in `rows`. | [`Widget.Text`](#widget.text) | - |
| icon | The item's icon. Use the image's `tintColor` to color it. Pass `{ value, tooltip }` to show a tooltip when the icon is hovered. | [`Image.ImageLike`](./user-interface/icons-and-images.md#image.imagelike) or `{ value: Image.ImageLike; tooltip: string }` | - |
| accessories | Text or icons beside the subtitle in `tiles`, at the end of the line in `rows`. | [`Widget.Accessory`](#widget.accessory)`[]` | - |
| actions | The item's own actions. See [Item actions](#item-actions). | [`ActionPanel`](./user-interface/action-panel.md) | - |

### Widget.Media

Shows what's playing: artwork, title, artist and playback progress. Raycast advances the progress between updates while the card is on screen.

You describe playback as a sample: the `position` in seconds at the time `observedAt`. Update `media` whenever the player changes (play, pause, seek or a new track). Raycast doesn't change the playback state on its own.

- `onTogglePlayback` adds a Play/Pause action (⌘ P). `onNext` and `onPrevious` add Next Track (⌥ →) and Previous Track (⌥ ←, Alt on Windows). They're in the action panel.
- The playback actions come after your own `actions`. Without `actions`, Play/Pause is the primary action. If you add actions and want Enter to play or pause, put your own Play/Pause action first.
- Omit `media` when nothing is playing. The card then shows its [`Widget.EmptyState`](#widget.emptystate), and `onTogglePlayback` can still resume the player.
- `media.appIcon` shows the app that's playing in the card's corner. The corner stays empty without it, and while nothing is playing.
- Missing or broken artwork shows a placeholder. The progress bar appears from two-thirds width, when `media` has a `duration`.

#### Example

```typescript
import { Icon, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

import { player, type PlayerState } from "./player";

export default function NowPlaying() {
  const [state, setState] = useState<PlayerState>();

  useEffect(() => player.subscribe(setState), []);

  return (
    <Widget.Media
      isLoading={state === undefined}
      media={
        state?.track && {
          title: state.track.title,
          artist: state.track.artist,
          artwork: state.track.artworkUrl,
          duration: state.track.duration,
          position: state.position,
          observedAt: state.observedAt,
          isPlaying: state.isPlaying,
          appIcon: Icon.Music,
        }
      }
      onTogglePlayback={() => player.togglePlayback()}
      onNext={() => player.next()}
      onPrevious={() => player.previous()}
    >
      <Widget.EmptyState title="Nothing playing" subtitle="Play something in My Player" />
    </Widget.Media>
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| actions | The card's actions. They come before the playback actions, so the first one is the primary action. | [`ActionPanel`](./user-interface/action-panel.md) | - |
| media | What's playing. Omit when nothing is. See [Media object](#media-object). | `object` | - |
| onTogglePlayback | Adds a Play/Pause action after the card's actions. Update `media` once the player has changed. | `() => void` or `() => Promise<void>` | - |
| onNext | Adds a Next Track action. | `() => void` or `() => Promise<void>` | - |
| onPrevious | Adds a Previous Track action. | `() => void` or `() => Promise<void>` | - |
| children | An empty state for when nothing is playing. | [`Widget.EmptyState`](#widget.emptystate) | - |

#### Media object

| Property | Description | Type |
| --- | --- | --- |
| title<mark style="color:red;">\*</mark> | The track's title. | `string` |
| position<mark style="color:red;">\*</mark> | The playback position in seconds at `observedAt`. Must be 0 or more. | `number` |
| observedAt<mark style="color:red;">\*</mark> | When `position` was read, in milliseconds since the Unix epoch, such as `Date.now()`. | `number` |
| isPlaying<mark style="color:red;">\*</mark> | Whether the player was playing at `observedAt`. | `boolean` |
| artist | The artist or show. | `string` |
| artwork | The cover art. | [`Image.ImageLike`](./user-interface/icons-and-images.md#image.imagelike) |
| duration | The length in seconds. Omit for live streams or when it's unknown. | `number` |
| appIcon | The icon of the app that's playing, shown in the card's corner. | [`Image.ImageLike`](./user-interface/icons-and-images.md#image.imagelike) |

### Widget.Stats

Numbers with a title under each, and optional rings. For a single big number, use a `Widget.Stats` with one item.

Give an item a `fraction` to draw it as a ring beside the numbers. Without a `color`, rings are red, green, blue and purple from the outside in. When a page shows more than one number, each number with a ring gets a dot in its ring's color, and hovering a number highlights its ring.

#### Example

```typescript
import { Widget } from "@raycast/api";

export default function Fitness() {
  return (
    <Widget.Stats isLoading={false}>
      <Widget.Stats.Item title="Steps" value="8,214" fraction={0.82} />
      <Widget.Stats.Item title="Active minutes" value="34" fraction={0.57} />
      <Widget.Stats.Item title="Calories" value="1,920" isStale tooltip="Updated 15 minutes ago" />
    </Widget.Stats>
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| actions | See [Shared props](#shared-props). | [`ActionPanel`](./user-interface/action-panel.md) | - |
| children | Up to 12 stats, and an optional empty state. | [`Widget.Stats.Item`](#widget.stats.item) or [`Widget.EmptyState`](#widget.emptystate) | - |

### Widget.Stats.Item

One number in a [`Widget.Stats`](#widget.stats).

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | What the number is, shown under it. | `string` | - |
| value<mark style="color:red;">\*</mark> | The number as shown, such as `"426,651"` or `"62%"`. | `string` | - |
| id | A stable, unique identifier for the stat. Required when the stat has `actions`. Don't use the array index. | `string` | - |
| fraction | Draws a ring filled from 0 to 1. Omit it for no ring. | `number` | - |
| color | The ring's color. | [`Color.ColorLike`](./user-interface/colors.md#color.colorlike) | Red, green, blue, then purple |
| isStale | Whether the number is out of date, such as the last one kept after a refresh failed. A clock follows it. | `boolean` | `false` |
| tooltip | Shown when the number is hovered, such as how old a stale value is. | `string` | - |
| actions | The stat's own actions. See [Item actions](#item-actions). | [`ActionPanel`](./user-interface/action-panel.md) | - |

### Widget.Status

A card whose content is a status, such as "All systems operational", with an optional line of supporting text.

Use it when the status is the point of the widget, such as on a dashboard. For an empty, signed-out or error state of another template, use that template's [`Widget.EmptyState`](#widget.emptystate) instead, so the card doesn't change type as its data comes and goes.

#### Example

```typescript
import { Action, ActionPanel, Widget } from "@raycast/api";

export default function SystemStatus() {
  return (
    <Widget.Status
      isLoading={false}
      title="All systems operational"
      subtitle="Checked at 09:41"
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Status Page" url="https://example.com/status" />
        </ActionPanel>
      }
    />
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | The status. | `string` | - |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| subtitle | Supporting text under the status, such as when it was last checked. | `string` | - |
| actions | See [Shared props](#shared-props). | [`ActionPanel`](./user-interface/action-panel.md) | - |

### Widget.Timer

A countdown to `endsAt`, or a stopwatch counting up from `startedAt`. Raycast updates the time every second while the card is shown, so your widget only renders again when the timer itself changes, such as when it's paused. The time reads `m:ss`, and `h:mm:ss` from one hour.

- Set `duration` on a countdown to draw a bar that fills up as `endsAt` gets closer.
- Set `pausedAt` to stop the time where it was. To resume, clear it and move `endsAt` or `startedAt` forward by the time spent paused.
- Without `endsAt` or `startedAt`, such as before the timer starts, the card shows its [`Widget.EmptyState`](#widget.emptystate) and keeps its actions, so the user can start it.

#### Example

```typescript
import { Action, ActionPanel, Color, Icon, LocalStorage, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

const length = 25 * 60_000;

export default function Pomodoro() {
  const [endsAt, setEndsAt] = useState<number>();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    LocalStorage.getItem<number>("endsAt").then((value) => {
      setEndsAt(value);
      setIsLoading(false);
    });
  }, []);

  async function start() {
    const value = Date.now() + length;
    await LocalStorage.setItem("endsAt", value);
    setEndsAt(value);
  }

  return (
    <Widget.Timer
      isLoading={isLoading}
      title="Focus"
      subtitle="Write the docs"
      endsAt={endsAt}
      duration={length}
      color={Color.Red}
      actions={
        <ActionPanel>
          <Action title="Start Session" icon={Icon.Play} onAction={start} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Ready to focus?" subtitle="Start a 25-minute session" />
    </Widget.Timer>
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | What's being timed. | `string` | - |
| isLoading<mark style="color:red;">\*</mark> | See [Shared props](#shared-props). | `boolean` | - |
| subtitle | Supporting text under the title. | `string` | - |
| endsAt | When a countdown reaches zero. The time stays at zero afterwards. | `Date` or `number` | - |
| startedAt | When a stopwatch started. Used when there's no `endsAt`. | `Date` or `number` | - |
| duration | A countdown's full length in milliseconds. Draws a progress bar. | `number` | - |
| pausedAt | When the timer was paused. The time stays as it was at this moment. | `Date` or `number` | - |
| color | The bar's color, or the time's color when there's no bar. | [`Color.ColorLike`](./user-interface/colors.md#color.colorlike) | Primary text color |
| actions | See [Shared props](#shared-props). | [`ActionPanel`](./user-interface/action-panel.md) | - |
| children | An empty state for when the timer isn't running. | [`Widget.EmptyState`](#widget.emptystate) | - |

Times given as a `number` are in milliseconds since the Unix epoch, such as `Date.now()`.

### Widget.EmptyState

What a card shows when it has nothing else to show. Pass it as a child of any template except [`Widget.Status`](#widget.status), the way you'd pass a [`List.EmptyView`](./user-interface/list.md#list.emptyview) to a `List`. See [Empty states](#empty-states).

#### Example

```typescript
import { Action, ActionPanel, Icon, Widget } from "@raycast/api";

type Issue = { id: string; title: string };

export default function MyIssues(props: { issues: Issue[]; isSignedIn: boolean; isLoading: boolean }) {
  return (
    <Widget.List
      isLoading={props.isLoading}
      actions={
        props.isSignedIn ? undefined : (
          <ActionPanel>
            <Action title="Sign In" icon={Icon.Person} onAction={() => {}} />
          </ActionPanel>
        )
      }
    >
      {props.isSignedIn ? (
        <Widget.EmptyState title="No issues assigned" subtitle="You're all caught up" />
      ) : (
        <Widget.EmptyState title="Signed out" subtitle="Sign in to see your issues" />
      )}
      {props.issues.map((issue) => (
        <Widget.List.Item key={issue.id} title={issue.title} />
      ))}
    </Widget.List>
  );
}
```

#### Props

| Prop | Description | Type | Default |
| --- | --- | --- | --- |
| title<mark style="color:red;">\*</mark> | The main line, such as "No issues assigned" or "Signed out". | `string` | - |
| subtitle | Supporting text, such as what to do about it. | `string` | - |

## Types

### Widget.Text

Text that can have a color, used by [`Widget.List.Item`](#widget.list.item)'s `subtitle` and by [accessories](#widget.accessory).

```typescript
type Text = string | { value: string; color?: Color.ColorLike };
```

### Widget.Accessory

Text, an icon, or both, at the end of a [`Widget.List.Item`](#widget.list.item) or a [`Widget.Charts.Item`](#widget.charts.item), similar to a [`List.Item.Accessory`](./user-interface/list.md#list.item.accessory). Give it at least a `text` or an `icon`.

| Property | Description | Type |
| --- | --- | --- |
| text | The text. Secondary text color by default. | [`Widget.Text`](#widget.text) |
| icon | An icon in front of the text. Use the image's `tintColor` to color it. | [`Image.ImageLike`](./user-interface/icons-and-images.md#image.imagelike) |
| tooltip | Shown when the accessory is hovered. | `string` |

### Widget.Charts.Point

A reading at its time, for a [`Widget.Charts.Item`](#widget.charts.item) that places its points by time. Points can come in any order: they're drawn in time order.

| Property | Description | Type |
| --- | --- | --- |
| time<mark style="color:red;">\*</mark> | When the reading was taken: a `Date`, or a timestamp in milliseconds since the Unix epoch, such as `Date.now()`. | `Date` or `number` |
| value<mark style="color:red;">\*</mark> | The reading, or `null` for none at this time, such as while a sensor was offline, which breaks the line until the next reading. NaN and Infinity are left out instead, and the line joins the readings around them. | `number` or `null` |

### Widget.Gauges.Variant

How a [`Widget.Gauges`](#widget.gauges) draws its gauges. You can also pass the value as a string.

| Name | Value |
| --- | --- |
| Ring | `"ring"` |
| Dial | `"dial"` |

### Widget.List.Layout

How a [`Widget.List`](#widget.list) lays out its items. You can also pass the value as a string.

| Name | Value |
| --- | --- |
| Tiles | `"tiles"` |
| Rows | `"rows"` |

### Props types

`Widget.Props` describes the [shared props](#shared-props). Each template and item exports its own props type, such as `Widget.List.Props`, `Widget.List.Item.Props`, `Widget.Charts.Item.Props` and `Widget.EmptyState.Props`.
