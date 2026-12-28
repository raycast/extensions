# Gatus Status

View the status of endpoints monitored by your Gatus instance.

## Setup

1. Open the extension preferences.
2. Set **Gatus Base URL** to your instance, for example `https://status.twin.sh`.
3. If the instance requires authentication, set **Bearer Token**.

## Widgets

Add widgets to Raycast Root Search. All three use the extension preferences and refresh every minute.

- **Gatus Overview** shows the total number of endpoints up and reports outages or missing results.
- **Gatus Endpoints** shows up to 12 endpoints. Failed endpoints appear first, followed by endpoints with no result and then healthy endpoints.
- **Gatus Service** shows one endpoint’s latest status, uptime, and average response time. A dash means that the metric is unavailable. Only exact zero and full uptime appear as `0%` and `100%`.

### Choose a service

**Gatus Service** starts with the first available endpoint. Open the widget’s action menu and select **Choose Endpoint** to switch services. The widget and menu show 🟢 UP, 🔴 DOWN, or ⚪ UNKNOWN. A checkmark identifies the current endpoint. The menu appears when another endpoint is available.

Raycast saves your choice for each Gatus instance. If the selected endpoint disappears, the widget shows **Endpoint unavailable**. It resumes monitoring when the endpoint returns. Use **Choose Endpoint** to select a replacement. Use **Change Metrics Period** to select 24 hours (default), 7 days, or 30 days.

Use **Open Gatus Statuses** to see all endpoints and their details. You can also open the dashboard, refresh the widget, or change the extension preferences.
