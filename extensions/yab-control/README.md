# Yab Control

Control the Yab browser and its agent from Raycast. Everything goes through Yab's own `yab` command, so the
extension follows the same permissions and approvals as any other tool that drives Yab.

This is a community extension. It is not made by or affiliated with Yab.

## Commands

| Command             | What it does                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------- |
| Search Tabs         | Lists the window's tabs. Switch to, pin, rename, move to another space or close them.        |
| Switch Space        | Lists spaces. Switch to, rename or create one.                                               |
| Open URL            | Opens an address as a tab, or as a link that follows Yab's own link settings.                |
| Browser Settings    | Lists Yab's changeable settings by Settings page and changes them in place.                  |
| Run Agent Task      | Hands a task to Yab's agent and follows its steps and answer.                                |
| Agent Sessions      | Running and recent tasks. Read output, reply, steer, queue a follow-up or stop.              |
| Agent Routines      | Scheduled tasks. Create, run now or remove.                                                  |
| Agent Skills        | The site and system skills the agent follows, with their instructions.                       |
| Search Agent Memory | Searches and reads what the agent remembers.                                                 |
| Agent Status        | Menu bar item showing whether Yab is running, how many tasks are at work and which need you. |

## Setup

1. Install [Yab](https://yetanotherbrowser.com) in `/Applications`.
2. In Yab, open Settings › Developers and turn on "Let agents use Yab".
3. For agent tasks, connect an AI plan in Yab. Tasks use the plan selected there unless you pick another
   one in Run Agent Task.

The extension uses the `yab` command at `~/.local/bin/yab` when Yab installed it there (Settings ›
Developers › The yab command), and otherwise the copy inside `/Applications/yab.app`. Set "Yab Command
Path" in the extension's settings if yours lives elsewhere.

## How it talks to Yab

- **Reads** of tabs, spaces and settings use `yab exec` with `tabs()` and `native_context()`. No AI model
  is started. Each call shows up in Yab as a short "external" session, which Agent Sessions hides unless
  you choose All Sessions.
- **Changes** use Yab's native actions through `yab settings apply` (`tabs.close`, `tabs.pin`,
  `space.switch`, `settings.set.*`, …). When Yab wants your yes first, the toast says so.
- **Tasks** run as a detached `yab "<task>"` process that logs to the extension's support folder, so
  closing Raycast never interrupts a task. The logs hold what the agent wrote, as plain text, and are
  removed after 14 days.
- **The menu bar item** refreshes every 30 seconds with `yab status`, and reads the session list only
  while Yab is running. Neither call registers a session in Yab.

## Things worth knowing

- **Tabs are those of the window in front.** Tabs parked in other spaces are not listed.
- **Agent tabs can't be switched to.** Yab only lets the task that opened a tab show it, so the action for
  an agent's tab opens a copy in your own tabs instead.
- **A tab pinned in every space can't be closed from here.** Yab refuses; unpin it first.
- **Open URL as a link** follows Yab's "Small windows for links" setting, so it may open a Small Window
  rather than a tab. The default, a tab, avoids that.
- **Sessions last for one run of Yab.** Restarting Yab clears the list.
- **Only finished sessions are replayed.** Output of a task that was stopped is available if this
  extension started or followed it.
- **Routines can't be paused or resumed from here.** Yab accepts that only from its own agent, so pause a
  routine in Yab. A paused routine is still shown as paused.
- **Images in agent output are shown as text.** An answer, a memory page or a skill can contain an image
  address written by a web page the agent read, and showing the image would contact that address. Code
  that contains image syntax gains a backslash for the same reason.
- **Tab icons** come from a favicon service, which receives each tab's hostname. Turn off "Show website
  icons" in the extension's settings to keep hostnames on this Mac.
- Mail and files are not included: they need "Mail tools in other apps" turned on in Yab.
