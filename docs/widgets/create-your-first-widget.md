---
description: Build a widget that shows the Hacker News front page in Root Search.
---

# Create Your First Widget

This guide adds a widget to an existing extension. It starts with a static card and ends with a list of Hacker News stories that refreshes in the background.

If you don't have an extension yet, follow [Create Your First Extension](../basics/create-your-first-extension.md) first.

## Declare the widget

Widgets are declared in their own `widgets` array in `package.json`, next to `commands`:

```json
{
  "name": "hacker-news",
  "title": "Hacker News",
  "commands": [],
  "widgets": [
    {
      "name": "top-stories",
      "title": "Top Stories",
      "description": "The current Hacker News front page"
    }
  ]
}
```

The widget's `name` maps to its source file in `src/widgets`, so `top-stories` maps to `src/widgets/top-stories.tsx`. See [Widget properties](../information/manifest.md#widget-properties) for every field, including icons and preferences.

## Return a template

Create `src/widgets/top-stories.tsx`. A widget's default export is a React component that returns one of the [widget templates](../api-reference/widget.md). Start with a static status:

```typescript
import { Widget } from "@raycast/api";

export default function TopStories() {
  return <Widget.Status title="Top Stories" subtitle="Nothing loaded yet" isLoading={false} />;
}
```

`isLoading` is required. It tells Raycast when the card is complete: Raycast keeps showing the previous card until your widget renders with `isLoading={false}`. See [Loading](./lifecycle.md#loading).

## Run it

Start the development server from your extension's folder:

```bash
npm run dev
```

Open Raycast, run **Manage Widgets**, find **Top Stories** and press Enter to add it. The card appears at the top of Root Search. When you save a change, the development server rebuilds the extension, and the card restarts with your new code.

## Load data

Replace the status with a list of stories. Keep `isLoading` true while the request is in flight:

```typescript
import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";

type Story = { objectID: string; title: string; url: string | null; points: number; num_comments: number };

export default function TopStories() {
  const { data, isLoading, error, revalidate } = useFetch<{ hits: Story[] }>(
    "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=12",
    {
      // Widgets can't show a toast on their own, so the card shows the error instead.
      onError: () => {},
    },
  );

  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Hacker News" url="https://news.ycombinator.com" />
          <Action title="Reload Stories" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load stories" subtitle="Check your connection and reload" />
      ) : (
        <Widget.EmptyState title="No stories" />
      )}
      {data?.hits.map((story) => {
        const comments = `https://news.ycombinator.com/item?id=${story.objectID}`;
        return (
          <Widget.List.Item
            key={story.objectID}
            id={story.objectID}
            title={story.title}
            subtitle={`${story.points} points`}
            accessories={[{ text: String(story.num_comments), icon: Icon.SpeechBubble, tooltip: "Comments" }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={story.url ?? comments} />
                <Action.OpenInBrowser title="Open Comments" url={comments} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
```

When there are no stories, or the request fails, the card shows its [empty state](../api-reference/widget.md#empty-states) and keeps its actions, so the user can reload.

Try the card at different sizes with ⌘ + and ⌘ −. At quarter and third width it shows one story at a time, and Enter opens that story. Wider cards show stories side by side, and Enter opens Hacker News. For a denser list, set `layout={Widget.List.Layout.Rows}`. The [`Widget.List`](../api-reference/widget.md#widget.list) reference describes both layouts.

{% hint style="info" %}
A widget list shows up to 12 items, so the request asks for 12 stories.
{% endhint %}

## Refresh in the background

While the card is visible, your widget keeps running, so effects and timers keep it up to date. Once Raycast is closed, the widget stops. To keep the card fresh for the next time Raycast opens, add an `interval`:

```json
{
  "name": "top-stories",
  "title": "Top Stories",
  "description": "The current Hacker News front page",
  "interval": "15m"
}
```

Raycast then runs the widget every 15 minutes while it's hidden, saves the finished card, and stops the widget again. See [Refreshing](./lifecycle.md#refreshing).

## Next steps

- Read the [lifecycle](./lifecycle.md) rules for loading, caching, actions and sign-in.
- Explore the other templates in the [Widget API reference](../api-reference/widget.md): charts, gauges, media, stats, statuses and timers.
- Add [preferences](../information/manifest.md#widget-properties) so people can configure the widget from its extension's settings.
