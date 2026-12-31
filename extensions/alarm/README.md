# Alarm

Set one-time or recurring alarms in English or Chinese. When an alarm rings, a floating glass panel appears without taking keyboard focus. Click **Snooze**, choose twice the snooze length, or click **Dismiss**. Clicking elsewhere leaves the alarm open.

<img src="media/hud-preview.png" alt="Alarm panel with snooze and dismiss buttons" width="360" />

## Enable automatic ringing

Open **Raycast Settings → Extensions → Alarm** and enable **Alarm Menu Bar**. Keep Raycast running. You can hide the icon when there are no active alarms in the extension preferences.

The menu bar requests a background refresh every 10 seconds. macOS may delay it, especially on battery. Alarms cannot wake a sleeping Mac or ring while Raycast is closed. At the next refresh, Alarm checks for overdue alarms. Occurrences more than 12 hours old are marked missed.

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

The menu bar turns red while ringing. Use it to start a countdown, edit upcoming alarms, or respond to individual alarms. If several alarms ring together, the panel buttons apply to all remaining alarms. Dismiss or snooze one in **Manage Alarms** or the menu bar to remove just that alarm from the panel.

| In Manage Alarms                                                          | Shortcut     |
| ------------------------------------------------------------------------- | ------------ |
| Create from the preview, edit an active alarm, or dismiss a ringing alarm | ↵            |
| Create from the search text while an existing alarm is selected           | ⇧⌘↵          |
| New alarm / Edit / Duplicate                                              | ⌘N / ⌘E / ⌘D |
| Turn on or off / Snooze                                                   | ⌘T / ⌘S      |
| Skip the next occurrence                                                  | ⇧⌘K          |
| Preview sound in the form                                                 | ⇧⌘P          |

## Preferences

- **Default Sound** and **Sound Volume** control the ringtone and target volume. Choose a different sound for each alarm in its form. Ringing starts at 75% of the target volume and rises to full strength.
- **Ring Duration** controls how long the panel stays open. **Snooze Length** sets the first button. The second button doubles it.
- **Auto-Snooze** rings again at full target volume if you leave the panel unanswered. Choose an interval and a retry limit, or select Unlimited. Once the limit is reached, the occurrence is marked missed. Recurring alarms keep their next scheduled occurrence.
- **Menu Bar Display** offers Smart, Time, and Icon Only. Smart shows the time, then switches to minutes remaining within the last hour.

## 中文说明

请在 **Raycast 设置 → Extensions → Alarm** 启用 **Alarm Menu Bar**，并保持 Raycast 运行。菜单栏每 10 秒请求一次后台刷新，实际响铃时间可能延后。Mac 睡眠或 Raycast 退出期间无法响铃。

在 **Quick Alarm** 或 **Manage Alarms** 输入 `明早7点半 起床`、`30分钟后 喝茶` 或 `每周一、三、五 9点 站会`。多个闹钟一起响时，悬浮窗按钮会处理所有仍在响铃的闹钟。要单独关闭或稍后提醒，请在菜单栏或管理列表里操作。
