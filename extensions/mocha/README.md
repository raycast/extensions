# Mocha

Create and finish personal tasks without leaving Raycast. You need a [Mocha account](https://mocha.day) and an internet connection for task commands. The Mac app is optional.

**Draft status** — Task commands are disabled in this review build. The local timer works independently. The instructions below describe the connected release.

## Connect

Task commands use your live Mocha account. Once you grant write access, Quick Add saves immediately and Return in a task list completes the selected task. The timer works without signing in.

Run **Today’s Tasks** and sign in to Mocha in your browser. Choose task write access to add or complete tasks. With read access alone you can browse and search. To remove your local sign-in, run **Sign out of Mocha**. To revoke the grant, open [Mocha Connections](https://mocha.day/connect).

## Shortcuts

- **Quick Add Task** — Assign a hotkey, type `Review designs tomorrow at 3pm`, and press Return to save. End with `today` or `tomorrow` and optionally `at 14:30` or `at 3pm`. A day without a time uses 9 am on your Mac. Without a date, Mocha applies your task defaults.
- **Add Task** — Include notes and an optional due date. Press Command-Return to save directly.
- **Create Task from Selection** — Select text in another app, invoke the command and review it before saving. The first line becomes the title. If it exceeds 120 characters, the entire selection goes into notes. Remove anything private before submitting.
- **Today’s Tasks** — Filter open tasks due today in your Mac’s time zone.
- **Search Tasks** — Search open task titles. In either list, Return completes the selected task. Use Command-R to refresh.
- **Start Focus Session** — Start a local 25-minute menu bar timer. Keep the Focus Timer command enabled. The timer updates every minute and does not sync to Mocha.

## Privacy

Raycast manages OAuth tokens. Task commands send requests directly to Mocha. Search filters results on this Mac. The extension does not persist task text. The timer stores its end time locally. If a save cannot be confirmed, check Search Tasks before submitting again.
