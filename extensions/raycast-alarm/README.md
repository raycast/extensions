<p align="center">
  <img src="assets/extension-icon.png" alt="Alarm for Raycast" width="112" height="112" />
</p>

<h1 align="center">Alarm for Raycast</h1>

<p align="center">
  <strong>The missing native macOS Alarm extension for Raycast.</strong><br/>
  Horo-style one-line keyboard speed · Due-style bilingual NLP &amp; persistent Auto-Snooze · Native SwiftUI floating glass HUD · Zero-idle <code>launchd</code> backend.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#bilingual-keyboard-syntax">Syntax</a> ·
  <a href="#why-alarm-for-raycast">Features</a> ·
  <a href="#中文简介">中文说明</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/YiwenZhu77/raycast-alarm/main/docs/hud-preview.png" alt="Floating SwiftUI Glass Alarm HUD" width="360" />
</p>

---

## Why Alarm for Raycast?

Raycast's popular `Timers` extension has countdown timers and stopwatches, while macOS Clock lacks fast keyboard entry and persistent reminders. **Alarm for Raycast** bridges that gap:

- **One-line keyboard entry (EN + 中文)**: Type `@14:30 design review #work`, `tomorrow 8am standup`, `1.5h tea`, or `明早7点半 起床 #日常` in **Quick Alarm** or right inside **Manage Alarms**.
- **Unmissable native floating HUD**: A custom non-activating SwiftUI frosted-glass HUD floats cleanly above all Spaces and full-screen apps—it **never steals keyboard focus while you're typing** and **never vanishes on accidental outside clicks**, yet responds on the first click to **Snooze**, **+2× Snooze**, or **Dismiss**.
- **Loud, real Apple Clock ringtones**: Defaults to macOS's built-in **Radar** ringtone at 100% target volume with a rising loop (`75% → 90% → 100%`), plus 11 other native macOS ringtones (`Radial`, `Alarm`, `Beacon`, `Reflection`, `Daybreak`, `Signal`, `Chimes`, `Bell Tower`, `Apex`, `Circuit`, `Uplift`) and classic system sound fallbacks.
- **Due-inspired Auto-Snooze**: Ignore or miss an alert and it automatically re-rings on your configured cadence without ever disabling recurring alarms.
- **Zero-idle `launchd` reliability**: A single user `LaunchAgent` wakes a standalone zero-dependency Node runner right on time—no always-on background daemon, and scheduled alarms still fire even when Raycast is closed.
- **Smart Menu Bar**: Shows `14:30` when >60 min away, rounded-up minutes (`42m`) within an hour, `<1m` in the final minute, and a red ringing indicator with quick actions.

---

## Bilingual Keyboard Syntax

Use **Quick Alarm** for zero-UI creation, or type directly into **Manage Alarms** for live inline preview (`@` prioritizes Create; otherwise matching alarms stay first and `⌘↵` creates directly).

| Input                                            | Parsed Result                    |
| ------------------------------------------------ | -------------------------------- |
| `@14:30 design review #work`                     | Next `14:30`, tagged `#work`     |
| `30m`, `1.5h`, `1h15m tea`, `in 45 seconds`      | Relative countdown               |
| `tomorrow 8am standup`, `friday 5pm demo`        | Explicit future day + time       |
| `every tue/thu 8am`, `weekdays 7:30`             | Recurring schedule               |
| `明早7点半 起床 #日常`                           | Tomorrow `07:30`, tagged `#日常` |
| `半小时后 看实验`, `1小时20分钟后 汇报`          | Chinese relative countdown       |
| `每天 8点 30分 吃药`, `每周一、三、五 9:00 站会` | Chinese recurring alarms         |

> Bare times use a 24-hour clock (`8:30` = 08:30, `20:30` = 20:30). Past times roll over to tomorrow unless you explicitly say `today` / `今天`.

### Keyboard Shortcuts (`Manage Alarms`)

| Action                                                       | Shortcut           |
| ------------------------------------------------------------ | ------------------ |
| Primary action (Dismiss ringing / Edit active / Turn On off) | `↵`                |
| New / Edit / Duplicate alarm                                 | `⌘N` / `⌘E` / `⌘D` |
| Toggle On/Off / Snooze submenu                               | `⌘T` / `⌘S`        |
| Skip next recurring occurrence                               | `⇧⌘K`              |
| Preview sound (in Alarm Form)                                | `⇧⌘P`              |
| Delete alarm (with confirmation)                             | `⌃X`               |

---

## Install

Requires **macOS**, **Raycast**, **Node.js 22+**, and **Xcode Command Line Tools** (`swiftc`).

```bash
git clone https://github.com/YiwenZhu77/raycast-alarm.git
cd raycast-alarm
npm ci
npm run dev
```

Once `built extension successfully` appears, press `Ctrl+C` and search Raycast for **Manage Alarms**, **Quick Alarm**, or **Alarm Menu Bar** (or use Raycast's **Import Extension** on this folder).

---

## Architecture & Maintenance

- **State**: Atomic cross-process locked JSON at `~/.config/raycast-alarm/alarms.json` (overridable via `RAYCAST_ALARM_DATA_DIR`).
- **Scheduler**: Single user LaunchAgent `~/Library/LaunchAgents/com.raycast-alarm.scheduler.plist` (automatically removed when no alarms are active).
- **Self-healing**: Built-in **Scheduler Health**, **Repair Scheduler**, and **Remove Scheduler** actions inside **Manage Alarms**.
- **Testing**: `npm test` runs 171 Vitest unit & isolated integration tests without touching your real `~/Library/LaunchAgents`.

```bash
npm test          # 171 Vitest unit & integration tests
npm run typecheck # TypeScript check
npx eslint .      # Raycast ESLint rules
npm run build     # Production Raycast build
```

---

## 中文简介

**Alarm for Raycast** 填补了 Raycast `Timers` 扩展长期缺少真闹钟的空白：

- **极速双语速输**：在 `Quick Alarm` 或 `Manage Alarms` 搜索框直接输入 `明早7点半 起床 #日常`、`30分钟后 看实验`、`每周一、三、五 9:00`、`@14:30 开会 #工作` 即可一行建好闹钟。
- **防误触原生悬浮玻璃弹窗**：SwiftUI 原生磨砂玻璃 HUD，置顶显示且**不抢输入法焦点**——打字按空格/回车、鼠标点击桌面其他窗口都不会让闹钟消失，只有明确点击 **Snooze / +10 min / Dismiss** 才响应。
- **响亮清晰的苹果原生铃声 + Auto-Snooze**：默认使用苹果时钟经典 `Radar` 铃声（100% 音量渐强），支持 12 款原生铃声；未响应自动进入 Due 式 Auto-Snooze，且周期闹钟漏响绝不会被误禁用。
- **零常驻 `launchd` 调度**：无活跃闹钟零后台进程，Raycast 关闭也能准点响铃。

## License

[MIT](LICENSE)
