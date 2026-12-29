# FluentBoards

Manage your [FluentBoards](https://fluentboards.com/) (Free & Pro) boards, tasks, subtasks, labels, attachments, notifications, reports, and time tracking directly from Raycast.

## Features

- **Search Tasks & Timer**: Search tasks across all boards (including `#ID` lookup) and press **Enter** to start, switch, or stop a task timer. Logged time is automatically submitted to FluentBoards Pro Time Tracking (rounded up to whole minutes).
- **Dashboard**: View task counts, today's logged hours, overdue/upcoming/assigned tasks, and jump directly into boards.
- **Reports**: Inspect Overview, Tasks, Timesheet (Pro), and Activity reports with date-range and board filters, rendered with visual bar charts and one-click Markdown copy.
- **Browse Boards & Tasks**: Create, edit, and delete boards; filter tasks by stage; manage assignees, 30-color FluentBoards labels (multi-select, inline create & edit), start/due dates, reminders (Pro), estimated time, subtasks & subtask groups (Pro), comments with clipboard image paste, custom fields (Pro), and file/link/clipboard-screenshot attachments (Pro).
- **Publish New Task & Create from Template**: Quickly publish new tasks with full metadata or clone from Pro task templates.
- **Notifications**: Browse unread/all notifications and mark one or all as read.
- **Menu Bar Timer**: Keep your active task timer and unread notification count visible in the macOS menu bar.
- **Optional Tide (潮汐) Integration**: Optionally trigger an Apple Shortcut when starting a timer and stop focus audio when finishing.
- **Bilingual UI**: English by default, with an option to switch the interface to Simplified Chinese (中文) in Extension Preferences.

## Setup

1. Open your WordPress Admin Dashboard and go to **Users → Profile → Application Passwords**.
2. Enter a name (for example `Raycast FluentBoards`) and click **Add New Application Password**.
3. Copy the generated password and enter the following in the extension preferences:
   - **WordPress Site URL**: Root URL of your WordPress site (e.g. `https://yourdomain.com`, without `/todo`).
   - **FluentBoards Portal URL**: Frontend portal URL used when opening boards/tasks in the browser (e.g. `https://yourdomain.com/todo`).
   - **WordPress Username**: Your WordPress username or email.
   - **Application Password**: The password generated in step 2.

> **Note**: Time Tracking, Subtasks, Custom Fields, Attachments, Timesheet Reports, Reminders, and Task Templates require **FluentBoards Pro** with the corresponding modules enabled.

### Optional: Tide Focus Audio Integration (macOS)

1. Enable **Tide Integration** in Extension Preferences.
2. Create an Apple Shortcut (default name `FB Start Focus`, customizable in preferences) with your preferred Tide focus/sound action.
3. When you press **Enter** on a task to start timing, the shortcut runs automatically; pressing **Enter** again logs the elapsed minutes to FluentBoards and quits Tide to stop the audio.
