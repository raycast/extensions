# Alarm

Set one-time or recurring alarms in English or Chinese on **macOS** and **Windows**. When an alarm rings, a floating glass panel appears without taking keyboard focus. Click **Snooze**, choose twice the snooze length, or click **Dismiss**. Clicking elsewhere leaves the alarm open.

<img src="media/hud-preview.png" alt="Alarm panel with snooze and dismiss buttons" width="360" />

## Enable automatic ringing

- **macOS**: Open **Raycast Settings → Extensions → Alarm** and enable **Alarm Menu Bar** (you do not need **Alarm Monitor** when the menu bar is enabled). Keep Raycast running. You can hide the icon when there are no active alarms in the extension preferences.
- **Windows**: Run **Alarm Monitor** once (or enable **Background Refresh** for **Alarm Monitor** in **Raycast Settings → Extensions → Alarm**) and keep Raycast running. **Alarm Monitor** refreshes every 10 seconds in the background and shows your next upcoming alarm directly in Raycast search.

Raycast requests a background refresh every 10 seconds. The operating system may delay it, especially on battery. Alarms cannot wake a sleeping computer or ring while Raycast is closed. At the next refresh, Alarm checks for overdue alarms. Occurrences more than 12 hours old are marked missed.

## Set an alarm

Run **Quick Alarm** and enter a time, an optional name, and any tags. Or type in **Manage Alarms** to see a preview alongside matching alarms. Start with `@` to put the Create row first.

| Example                                  | When it rings                  |
| ---------------------------------------- | ------------------------------ |
| `30m tea` or `半小时后 喝茶`             | In 30 minutes                  |
| `@14:30 design review #work`             | At the next 14:30              |
| `tomorrow 8am standup` or `明早8点 站会` | Tomorrow at 08:00              |
| `明早7点半 起床 #日常`                   | Tomorrow at 07:30              |
| `weekdays 7:30` or `工作日 7点半`        | Monday through Friday at 07:30 |
| `every tue/thu 8am` or `每周二、四 8点`  | Tuesday and Thursday at 08:00  |

Times without AM or PM use the 24-hour clock. If a time has already passed, it rolls over to tomorrow unless you specify `today` or `今天`.

## Manage alarms

On macOS, the menu bar turns red while ringing. On Windows, **Alarm Monitor** updates its subtitle in Raycast search. If several alarms ring together, the panel buttons apply to all remaining alarms. Dismiss or snooze one in **Manage Alarms** (or the macOS menu bar) to remove just that alarm from the panel.

| In Manage Alarms                                                          | macOS   | Windows               |
| ------------------------------------------------------------------------- | ------- | --------------------- |
| Create from the preview, edit an active alarm, or dismiss a ringing alarm | ↵       | Enter                 |
| Create from the search text while an existing alarm is selected           | ⇧⌘↵     | Ctrl+Shift+Enter      |
| New alarm / Edit                                                          | ⌘N / ⌘E | Ctrl+N / Ctrl+E       |
| Duplicate / Delete                                                        | ⌘D / ⌃X | Ctrl+Shift+S / Ctrl+D |
| Turn on or off / Snooze                                                   | ⌘T / ⌘S | Ctrl+T / Ctrl+S       |
| Skip the next occurrence                                                  | ⇧⌘K     | Ctrl+Shift+K          |
| Preview sound in the form                                                 | ⇧⌘P     | Ctrl+Shift+P          |

## Preferences

- **Default Sound** and **Sound Volume** control the ringtone and target volume. Choose a different sound for each alarm in its form. Ringing starts at 75% of the target volume and rises to full strength.
- **Ring Duration** controls how long the panel stays open. **Snooze Length** sets the first button. The second button doubles it.
- **Auto-Snooze** rings again at full target volume if you leave the panel unanswered. Choose an interval and a retry limit, or select Unlimited. Once the limit is reached, the occurrence is marked missed. Recurring alarms keep their next scheduled occurrence.
- **Menu Bar Display** (macOS) offers Smart, Time, and Icon Only. Smart shows the time, then switches to minutes remaining within the last hour.

## 中文说明

- **macOS**：在 **Raycast 设置 → Extensions → Alarm** 启用 **Alarm Menu Bar**（启用菜单栏后无需再开 **Alarm Monitor**），并保持 Raycast 运行。
- **Windows**：首次使用时请运行一次 **Alarm Monitor**（或在 **Raycast 设置 → Extensions → Alarm** 中为 **Alarm Monitor** 开启 **Background Refresh**），并保持 Raycast 运行。

后台每 10 秒检查一次到期闹钟；电脑睡眠或退出 Raycast 期间无法响铃。在 **Quick Alarm** 或 **Manage Alarms** 输入 `明早7点半 起床`、`30分钟后 喝茶` 或 `每周一、三、五 9点 站会` 即可创建。多个闹钟同时响铃时，悬浮窗按钮会处理所有仍在响铃的闹钟；如需单独关闭或稍后提醒，请在 **Manage Alarms**（或 macOS 菜单栏）中操作。
