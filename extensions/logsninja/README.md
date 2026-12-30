# LogsNinja Metrics

See your [LogsNinja](https://logsninja.com) metrics at a glance in Raycast's Root Search.

LogsNinja is a freemium service. The free plan covers one project, up to 3 members and 3,000 events a month; paid plans add more events, projects and members. See [the pricing](https://logsninja.com/en/#pricing).

![The Metrics widget in Root Search](media/widget.png)

## Requirements

A [LogsNinja](https://logsninja.com) account, on the free plan or a paid one. Metrics are sent to LogsNinja with its API, see [the documentation](https://logsninja.com/en/docs).

## Widget

**Metrics** shows up to 12 metrics as large numbers, with their name and emoji, and refreshes every 15 minutes. Hover a number to see its project and when it last changed. Add it with **Manage Widgets**, then pick its size.

By default it shows the metrics on your first project's dashboard, in the same order.

## Choose Metrics

![Choosing the widget's metrics](media/choose-metrics.png)

Pick the widget's metrics and their order, from one project or several. Choose a project in the menu at the top right, then press Enter on a metric to show or hide it, and use ⌘⌥↑ and ⌘⌥↓ (Ctrl+Alt+↑ and Ctrl+Alt+↓ on Windows) to move it. When the widget mixes projects, each metric shows its project's name.

## Sign-in

The first time, press Enter on the widget (or open **Choose Metrics**) and sign in to LogsNinja in your browser. Raycast gets a read-only session: it can see your organizations, projects and metrics, and cannot change anything.

Signing out, with **Sign out** in Choose Metrics or from the extension's settings, ends the session on LogsNinja too. You can also end it from **Log out all devices** in your LogsNinja account.
