# Shape Calendar

Search, create, and manage your training activities from [Shape Calendar](https://shapecalendar.com).

## Setup

Run any command and sign in with your Shape Calendar account when prompted. You can revoke access at any time from [Shape Calendar Settings](https://shapecalendar.com/settings/api-access).

## Commands

- **Search Activities** — Browse your planned and completed activities with a detail view
- **This Week** — See your training plan for the current week at a glance
- **Training Status** — Readiness, training load, and health metrics, with a preview right in the command row
- **Today's Workout** — Pin to root search to always see today's workout

## Widgets

Add Shape widgets from **Manage Widgets** in Raycast. Sign in through any Shape command first, or use the widget's sign-in action. Widgets use the same Shape connection as the commands.

- **Today & Next** — Today's workouts and your next planned session. Completed workouts have green sport icons. See distance, duration, and training load, then open a workout from its actions.
- **Readiness** — A dial showing today's readiness score and band. Hover for training guidance.
- **Recovery Snapshot** — Today's sleep duration, HRV, and resting heart rate. Missing readings are shown as a dash.
- **Nutrition** — Today's logged calories, protein, carbs, and fat. Missing values are shown as a dash; hover to see any targets you have set in Shape. Open Shape to view or log food.
- **Training Load** — Fitness, fatigue, and form, with the current load ratio on hover.

Resize and reorder widgets in Manage Widgets. Narrow cards page between items; a wider Today & Next card can show today's workout and the next session side by side. Widgets refresh every 30 seconds while visible and every five minutes in the background. Use **Refresh** in their actions for an immediate update. Cached readings remain visible if a refresh fails; sign-in, missing-data, and rest-day states are shown in the card.

## Shape MCP

The extension bundles [Shape's MCP server](https://shapecalendar.com/mcp) for Raycast AI. Raycast connects to the server and discovers its tools, so training features stay in sync with Shape without separate tool implementations in the extension.

Open **Ask Shape Calendar** or mention `@shape-calendar` in AI Chat. Sign in with your Shape account when Raycast prompts you. You can also manage the connection in **Manage MCP Servers**. MCP sign-in is separate from the sign-in used by the regular commands and widgets; existing command sign-ins continue to work.

Ask Shape Calendar questions like:

- "What did I do this week?"
- "How was my last workout?"
- "Schedule a 10k run for tomorrow"
- "Create a training plan for next week"
- "Should I train hard today?"
- "How did I sleep this week?"
- "How was my heart rate during my last run?"
- "Mark all my planned workouts as completed"
