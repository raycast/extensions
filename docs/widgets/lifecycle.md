---
description: Learn when widgets run, how they load and refresh, and the rules for actions and sign-in.
---

# Lifecycle

Widgets aren't long-lived processes. Raycast starts your widget when its card needs data, keeps it running while the card is on screen, and stops it when the card is hidden. In between, Raycast shows the last card your widget finished rendering.

## How a widget runs

Each time Raycast refreshes a widget, it starts your widget's code fresh. Nothing in memory survives from one run to the next, so keep data you want to reuse in [`Cache`](../api-reference/cache.md) or [`LocalStorage`](../api-reference/storage.md), for example with [`useCachedPromise`](../utils-reference/react-hooks/useCachedPromise.md).

Inside a widget:

- `environment.launchType` is always `LaunchType.Background`.
- `environment.commandName` is the widget's `name` from the manifest.

Raycast runs your widget when:

- Raycast starts, or the extension is updated or enabled.
- The user adds the widget.
- The card is shown and the widget isn't already running.
- The widget's `interval` comes up while Raycast is hidden (see [Refreshing](#refreshing)).
- The user changes the widget's or the extension's preferences.
- You save a change while `npm run dev` is running.

Manage Widgets and the extension's settings page also run your widget to draw its preview. Previews show the card without actions, so don't change anything on load (mark items as read, send messages and so on); do that from an action.

### While the card is visible

Your widget keeps running while its card is on screen. Effects, timers and subscriptions keep working, so the card can update live. Return cleanup functions from your effects: when the card is hidden, Raycast stops the widget after a five-second grace period, which lets a quick reopen keep the running widget.

### While Raycast is hidden

Raycast doesn't keep hidden widgets running. With an `interval`, it runs the widget in the background, waits for the first complete card, saves it and stops the widget. System sleep stops all widgets.

## Loading

`isLoading` is required on every template. It tells Raycast when the card is complete:

- Render with `isLoading={true}` while you fetch data.
- The first render with `isLoading={false}` completes the run. Raycast saves that card and, for a background refresh, stops the widget.
- React Suspense counts as loading.

While a new run is loading, Raycast keeps showing the last complete card. A widget with no saved card shows its name with "Loading…", or any content you've already supplied.

A run that doesn't finish within 30 seconds fails with "Widget refresh timed out." Make sure `isLoading` becomes `false` on errors too.

{% hint style="info" %}
Hooks from [`@raycast/utils`](../utils-reference/getting-started.md) keep `isLoading` true while they revalidate cached data. Pass their `isLoading` straight through so the card isn't saved half-loaded.
{% endhint %}

## Caching

Raycast saves the last complete card to disk, so it's shown immediately after a restart. The saved card contains only what's displayed: actions belong to the running widget and aren't saved. Until your widget is running again, the card offers only Raycast's own actions. When a card is reopened after its widget was stopped, it keeps its primary actions while the widget starts again, and running one waits for the widget's first complete card.

When you change a widget's code during development, Raycast discards that widget's saved card.

## Refreshing

Add an `interval` to the widget's [manifest entry](../information/manifest.md#widget-properties) to refresh it while Raycast is hidden, such as `"5m"` or `"1h"`. Use seconds (`s`), minutes (`m`), hours (`h`) or days (`d`). The shortest interval is 10 seconds.

- The interval applies only while the card is hidden. A visible widget is already running, so update it with your own effects or timers.
- Without an `interval`, the widget only refreshes when it's shown or when its preferences change. Its card can be out of date when Raycast opens.
- After many background runs fail in a row, Raycast waits longer between attempts.

Choose the longest interval that keeps your data useful. Every run starts your widget from scratch and may call your service.

## Actions

Pass an [`ActionPanel`](../api-reference/user-interface/action-panel.md) to a template's `actions` prop. The first action is the primary action: Enter or a click on the card runs it. Items in lists, charts, gauges and stats can have [their own actions](../api-reference/widget.md#item-actions), which a click on the item or its number hotkey (⌘ 1 to ⌘ 9) runs.

- Widgets support callback actions, including `Action`, `Action.OpenInBrowser`, `Action.CopyToClipboard`, `Action.Open` and `ActionPanel.Submenu`. `Action.Push`, `Action.SubmitForm` and `Action.PickDate` aren't supported: a widget can't show a view or a form, and using them stops the widget with an error. Launch a command for that.
- Actions belong to the item and card the user sees. An action pressed just after the widget renders again still runs, as long as the same item still has it. Once it's gone, the press is refused with "This widget action has expired. Try again after refreshing."
- An action has about 30 seconds to finish. The time spent in a sign-in flow or an alert doesn't count. An action that takes longer stops the widget with "Widget action timed out."
- An error thrown by an action shows a failure toast. The card stays as it is.

### Feedback and setup need an action

Because widgets run without the user asking, they can't interrupt the user on their own. These APIs only work inside an action:

- [`showToast`](../api-reference/feedback/toast.md) (updating a toast you already showed is fine), [`showHUD`](../api-reference/feedback/hud.md) and [`confirmAlert`](../api-reference/feedback/alert.md)
- [`openExtensionPreferences`](../api-reference/preferences.md#openextensionpreferences) and [`openCommandPreferences`](../api-reference/preferences.md#opencommandpreferences)
- [`launchCommand`](../api-reference/command.md#launchcommand) with `LaunchType.UserInitiated`
- Interactive [OAuth](../api-reference/oauth.md) authorization
- The [Browser Extension](../api-reference/browser-extension.md) API, while the browser extension isn't connected yet

Called during a run, they throw: "\<Extension> cannot open feedback or setup UI automatically. Invoke it from a widget action, or launch a normal command to complete setup."

`updateCommandMetadata` isn't available in widgets.

### Launching commands

Use [`launchCommand`](../api-reference/command.md#launchcommand) to open the rest of your extension, such as a command with the full list behind a widget:

```typescript
<Action
  title="Open All Issues"
  onAction={() => launchCommand({ name: "my-issues", type: LaunchType.UserInitiated })}
/>
```

- `LaunchType.UserInitiated` launches need an action. Raycast returns to Root Search and opens the command.
- `LaunchType.Background` launches work anytime.
- The target command must be enabled; otherwise the launch fails with a "No enabled command" error.
- Launching another extension's command may ask the user to confirm, as it does from commands.

## Signing in

Widgets use the normal [OAuth API](../api-reference/oauth.md), with one rule: **only start authorization from an action.** An automatic run can read and refresh tokens you've already stored, but can't open the authorization view.

When the user isn't signed in, render your widget's template with no items, a signed-out [empty state](../api-reference/widget.md#empty-states) and a sign-in action. After authorization, load the data again in the same action:

```typescript
import { Action, ActionPanel, Icon, OAuth, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Linear",
  providerIcon: "linear.png",
  description: "Connect your Linear account",
});

export default function MyIssues() {
  const [token, setToken] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Reading stored tokens is fine during an automatic run.
    client.getTokens().then((tokens) => {
      setToken(tokens?.accessToken);
      setIsLoading(false);
    });
  }, []);

  if (!token) {
    return (
      <Widget.List
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action
              title="Sign In"
              icon={Icon.Person}
              onAction={async () => {
                // signIn() runs authorizationRequest, authorize, the token exchange and setTokens.
                setToken(await signIn(client));
              }}
            />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Signed out" subtitle="Sign in to see your issues" />
      </Widget.List>
    );
  }

  // Issues fetches with the token and renders a Widget.List.
  return <Issues token={token} />;
}
```

If the user cancels authorization, Raycast restarts the widget, so its sign-in action is available again.

## Preferences

Widget [preferences](../information/manifest.md#widget-properties) work like command preferences:

- A widget inherits the extension's preferences and can override entries with the same `name`.
- [`getPreferenceValues`](../api-reference/preferences.md#getpreferencevalues) returns them. The generated type is `Preferences.Widgets.<WidgetName>`, for example `Preferences.Widgets.TopStories`.
- Users edit them in Manage Widgets, or on the extension's settings page, which **Configure Widget** in the card's action panel opens. `openCommandPreferences()` opens the widget's preferences, and `openExtensionPreferences()` opens the extension's.
- Adding a widget doesn't ask for its required preferences. Until they're filled in, the widget doesn't run: its card says "Set Up Extension" and "Complete setup to see live data.", and Enter opens its settings.
- Changing preferences restarts the extension's widgets.

## Errors

An error thrown while rendering, or an unhandled promise rejection, stops the widget. Its card shows that it couldn't refresh, with a **Show Widget Error** action. Raycast tries again the next time the card is shown or its interval comes up.

For expected problems, such as being offline or signed out, catch them and keep your template, with an [empty state](../api-reference/widget.md#empty-states) that explains what happened and an action to fix or retry it. Some mistakes, such as too many items, don't stop the widget; see [Limits](../api-reference/widget.md#limits).

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Your widget isn't in Manage Widgets | Make sure `npm run dev` is running and the build succeeded. A widget without a source file fails with "Missing widget entry point". |
| The card says it couldn't refresh | Run **Show Widget Error** from the card's action panel, and check the `npm run dev` output. |
| "Widget refresh timed out." | `isLoading` never became `false`. Check your error paths. See [Loading](#loading). |
| "\<Extension> cannot open feedback or setup UI automatically." | A toast, alert, preferences or sign-in call ran during a run. Move it into an action. See [Feedback and setup need an action](#feedback-and-setup-need-an-action). |
| "Widget action timed out." | An action took longer than about 30 seconds. See [Actions](#actions). |
| The card says "Complete setup to see live data." | A required preference is empty. Press Enter on the card, or run **Set Up Extension** from its action panel, and fill it in. See [Preferences](#preferences). |

## Best practices

- Always pass `isLoading`, and make sure it becomes `false` on success and on failure.
- Show cached data while you fetch fresh data, for example with `useCachedPromise` or `useFetch`.
- Do nothing on load that the user would notice. Ask for input, show feedback and sign in from actions.
- Make the primary action the one people want most, usually opening the item or the full list.
- Design for every size. Put the most important items first, since narrow cards leave the last ones out, and keep supporting text short.
- Give every template an empty state, and change its text for signed-out and error states instead of switching templates.
- Use the longest `interval` that keeps your data useful.
