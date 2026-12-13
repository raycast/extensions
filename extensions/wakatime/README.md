# WakaTime for Raycast

See where your coding time went, from your busiest day this week to the projects and languages you used most. Available on macOS and Windows.

![Coding Insights showing seven days of coding activity, with the busiest day highlighted and a line marking the daily average](media/coding-insights.jpg)

## Connect your account

1. Install [WakaTime from the Raycast Store](https://www.raycast.com/iammola/wakatime) and open **Show Coding Insights**.
2. Choose **Connect WakaTime**, approve access in your browser, and return to Raycast.

Raycast uses the same session for commands, widgets, and AI tools. WakaTime requests read access to summaries, projects, and private leaderboards. Its profile endpoint also requires the email permission for **Show Summary**.

| Other ways to connect      | Extension preferences                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Personal OAuth token       | Paste your [WakaTime OAuth token](https://wakatime.com/oauth) into **Personal Token or API Key**. Clear this field to switch to browser sign-in. |
| WakaTime-compatible server | Set **WakaTime API Base URL** to your server’s API endpoint and enter its API key in **Personal Token or API Key**.                              |

## Explore your coding time

Open **Show Coding Insights** and choose **Today**, **Yesterday**, **Last 7 Days**, or **Last 30 Days** (WakaTime Pro). Select a chart and press **Return** to expand it. The list below each chart gives the exact durations.

| Chart                                        | What it shows                                                                                                        |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Daily Activity                               | Compare daily totals against the average, including inactive days. For a single day, each block represents one hour. |
| Projects and Editors                         | See the five largest shares of tracked time as horizontal bars.                                                      |
| Languages, Categories, and Operating Systems | See how your time is divided. The ring groups entries beyond the top five under **Others**.                          |

## Widgets

Open **Manage Widgets** in Raycast and search for **WakaTime**. Add a widget to Root Search, then use **Configure Widget** in its action panel to change its settings.

- **Coding Today** shows today’s total. Set a daily goal to see a progress ring. Widen the widget to see your top language, project, and editor.
- **Coding Trend** charts the last seven days. The dashed line marks your daily average, including days with no activity.
- **Time Breakdown** ranks languages, projects, or editors by time. Choose today, yesterday, or the last seven days.

Select a widget and press **Return** to open **Show Coding Insights** for the same period. If you’re signed out, press **Return** to connect WakaTime first.

## Summary and leaderboards

| Raycast command                | What you can do                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| **Show Summary**               | Compare today with yesterday, check recent projects, or open charts for a selected range from the Actions menu. |
| **Show Public Leaderboard**    | Browse rankings and open a developer’s details to see their daily average, total time, and languages.           |
| **Show Private Leaderboards**  | Choose one of your private leaderboards to explore its rankings.                                                |
| **Show Today Summary** · macOS | Check today’s total in the menu bar. Open its menu to jump to Coding Insights or extension preferences.         |

## Ask Raycast AI

Mention `@wakatime` to ask about activity or a breakdown of your time. Both tools are read-only and use the last seven days by default.

- “How much time did I spend coding yesterday?”
- “Which day was my busiest in the last seven days?”
- “Which projects took the most time today?”
