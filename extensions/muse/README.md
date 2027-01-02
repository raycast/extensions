# Muse - Delegate Your Tasks to Muse

Send selected text or a screenshot to your personal [Muse assistant from Meta](https://ai.meta.com/muse/) through Apple Mail on macOS. Both commands let you review the capture and the request together. They mask the sender and recipient by default. **Return sends the selected quick action immediately.** Press **Esc** to leave without sending.

You can use Muse for free up to a limit. Once you reach it, you can wait for it to reset or choose one of [Meta’s optional paid subscriptions](https://www.meta.com/help/subscriptions/1021145227643680/) for a higher weekly allowance. Availability varies by region and account.

## Set up Muse and Apple Mail

1. Ask Muse to set up an email address. In Muse settings, [add and verify an email address you own](https://www.meta.com/help/superintelligence/1149305437517250/). Verification lets Muse recognize your requests without giving it access to your inbox.
2. In Raycast’s extension preferences, paste your assistant’s full `@muse.ai` address into **Muse Email**. Enter the verified sender address in **Send From** without a display name. Enable that same address in Apple Mail. The extension can check the address format, but only Muse can verify the sender.
3. Assign a [hotkey](https://manual.raycast.com/command-aliases-and-hotkeys) to either command or both. Each command works independently. You can turn off the other command in Raycast Settings under Extensions. When you first send a request, macOS may ask you to [allow Raycast to control Mail](https://support.apple.com/guide/mac-help/allow-apps-to-automate-and-control-other-apps-mchl108e1718/mac).

## Choose where Muse should reply

Both commands send email through Apple Mail, even when you choose **Muse** or **Silent**. **Preferred Reply Channel** tells Muse how to respond. The preview shows your current preference for every request, including saved quick actions.

- **Muse** asks your assistant to reply privately in the Muse app, including follow-up questions and reminders. This is the default.
- **Email** asks Muse to reply only to you in the original email thread.
- **Silent** asks Muse to skip routine replies and leave unclear steps pending. It still asks Muse to deliver reminders and change alerts you requested. Raycast closes quietly and shows an error if sending fails.

These preferences are instructions to Muse. The extension cannot guarantee silence, a reply channel or a response time.

## What does the email look like?

The subject is the action name. The body starts with your **Instruction**, followed by a short **Reply** section. A divider separates these instructions from **Quoted Text** or **Screenshot**. The source heading shows the local capture time and UTC offset so Muse can interpret requests such as “tomorrow.”

Each line of selected text starts with `>`. The message tells Muse to ignore instructions inside the source. For screenshots, the extension asks Mail to place the PNG below the text. Mail may display it elsewhere.

## Choose what to send

- **Selection to Muse** reads the text you selected in the front app. If nothing appears, select the passage again and check Raycast’s Accessibility permission.
- **Screenshot to Muse** hides Raycast while you drag a rectangle around part of the screen. Allow screen recording for Raycast if macOS asks. Press **Esc** to cancel. If the preview stays hidden, press your usual Raycast launcher hotkey once. The preview shows a thumbnail. Press **⌘ Y** on a quick action to inspect the full-size PNG in Quick Look. Mail attaches the original image.

The screenshot command loads your quick actions while you select a region. It asks Raycast to return as soon as the screenshot tool exits successfully and the file is ready.

Check the request, the source and the reply preference. To verify the exact sender and recipient, press **⌘ K** and choose **Show Email Addresses**. The preview masks both addresses again after 15 seconds or when you choose **Hide Email Addresses**. The request editor always masks the addresses.

If your quick actions fail to load, press **Return** to reload them using the same capture. Retrying never sends a message.

Search for an action or use the arrow keys. Press **Return** to send a default or saved request. Press **⌘ E** to edit it for this capture only. To type or dictate a different request, choose **One-Time Request…** and press **⌘ Return** when you are ready to send.

If Mail takes longer than 150 milliseconds, the extension asks Raycast to hide the window so you can keep working. “Sending to Muse…” means the request is still in progress. The extension reports success only after Apple Mail accepts the request. Silent mode skips both notifications. Errors still appear in every mode. If Raycast cannot close the preview after Mail accepts the request, the preview shows the result and disables sending another copy.

| Quick action | What does the request ask Muse to do? |
| --- | --- |
| Add to My Notes | Muse should save the important details as a note with a short title. |
| Remind Me | Muse should use **Reminder Time**, which defaults to tomorrow at 9 AM relative to capture time. |
| Add To-do | Muse should add the next action to your list and ask if it is unclear. |
| Add to Calendar | Muse should create an event and ask for missing details first. |
| Remember This | Muse should remember the key facts for future conversations and tell you what it could save. |
| Keep an Eye on This | Muse should watch for changes, clarify the source or duration if needed and tell you what it can monitor. |

For a first test, set **Preferred Reply Channel** to **Muse** or **Email**. Capture a harmless word that appears only in the image. Choose **One-Time Request…** and ask Muse to reply with that word. **⌘ Return sends a real email.** The message “Apple Mail accepted the request.” confirms only that Mail accepted it. Open the message in Mail’s Sent folder and check that it contains the PNG. Check Muse’s reply for the word to verify that it read the attachment. Muse may ask for confirmation or need additional connections or permissions to complete a task.

## Save a quick action without sending

1. Press **⌘ N** or choose **New Quick Action…** in either menu. Give the action a name such as “Summarize in Chinese” and write the instruction.
2. Press **⌘ Return** to save. Both commands now show the action below the defaults. The extension saves only the name and instruction.
3. Press **Esc** to leave, or review the highlighted action and press **Return** to send it with the current capture.

While writing a one-time request or editing with **⌘ E**, you can check **Save as a new quick action** and enter a name. **⌘ Return** then saves a new action without sending or changing the original.

Open **Manage Quick Actions…** from either command to manage the same list.

- Select a saved action and press **Return** to edit it. Press **⌘ Return** to save changes.
- Press **⌃ X** on a saved action and confirm to delete it.
- Press **Return** on a default action to hide or restore it in both commands.

You can also press **⌘ ⇧ E** to edit a saved action or **⌃ X** to delete it directly from the capture menu.

## What happens to my data?

Raycast stores saved actions and hidden defaults locally for this extension. Selected text goes into the email body as quoted material. A screenshot becomes a PNG attachment. The extension checks that the image still matches the preview before handing it to Mail. Screenshots must fit within 10 MiB and 64 million pixels.

The extension deletes the temporary image when Mail accepts the request or you close the preview. If a session ends unexpectedly, the next screenshot command clears pending images older than 30 minutes. The extension keeps no capture history.

The extension asks Apple Mail to send in the background without showing a compose window. If Raycast stays open after Mail accepts the request, press **Esc** to go back. Mail may open and keep copies in Drafts, Outbox or Sent. Your mail provider and Muse receive what you send. Check the preview for private information and [review Meta’s guidance for Muse Mail](https://www.meta.com/help/superintelligence/1608220770565889/).

The extension checks the addresses and reply preference again before sending. If they changed, reopen the command and review the new settings. Mail must have exactly one recipient and no unexpected attachments. If a check fails, review your Mail account, signature and automatic Cc or Bcc settings.

If Mail does not confirm the send, check Outbox and Sent before trying again. The extension never retries automatically. It asks for confirmation before retrying in the same preview. Closing that preview clears the warning.

This independent extension uses the app icon from Muse for Mac.

## Roadmap

**Apple Mail is currently the only way this extension sends requests to Muse.** Future versions could offer other ways to connect, depending on what Muse supports.

- An **official Muse SDK or API** could let you send selected text and screenshots directly from Raycast without setting up email.
- An **instant messaging integration** could send your request and any attachment to a private chat with Muse in a supported messaging app.
- A **URL scheme for the Muse app** could open Muse with your request already filled in, ready for you to review and send.
