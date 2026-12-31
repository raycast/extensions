# Dot - Delegate Your Tasks to Dot

Send selected text or a screenshot to your ChatGPT dot through Apple Mail on macOS. Both commands show the same quick actions. You can review the capture and the request together before you send them.

**Both commands require an eligible [paid ChatGPT plan](https://chatgpt.com/pricing/) and a [Dot email address](https://help.openai.com/en/articles/20001732-set-up-and-use-your-dots-email).** ChatGPT Free does not include Dot email. If you use a workspace, check that your admin allows Dot email before installing.

## Set up Apple Mail once

1. [Set up email for your dot](https://help.openai.com/en/articles/20001732-set-up-and-use-your-dots-email). Copy its full address from its ChatGPT profile into **Dot Email** in the extension preferences. The extension accepts one address at `dotmail.com` or a subdomain such as `workspace.dotmail.com`.
2. In **Send From**, enter the email address you use to sign in to the ChatGPT account that owns this dot. That address must already be enabled in Apple Mail. Enter just the address, without a display name. The extension uses Mail’s existing login.
3. Assign a [Raycast hotkey](https://manual.raycast.com/command-aliases-and-hotkeys) to either command or both. When macOS asks, allow Raycast to control Mail under [Privacy & Security > Automation](https://support.apple.com/guide/mac-help/allow-apps-to-automate-and-control-other-apps-mchl108e1718/mac).

## Choose how Dot should respond

Set **Preferred Reply Channel** in the extension preferences. Both commands still send requests through Apple Mail. The preview shows your reply preference.

- **ChatGPT** is the default. The request asks Dot to respond only in your private ChatGPT conversation, including any follow-up questions and reminders. For longer tasks, it asks Dot to acknowledge the request there when work starts.
- **Email** asks Dot to reply only to you in the same email thread.
- **Silent** asks Dot to do the work without contacting you. Dot should still deliver reminders you explicitly requested at the scheduled time. If a step needs clarification or approval, Dot should leave it pending. Raycast closes quietly when Mail accepts the request and still shows errors if sending fails.

The extension adds this instruction when you send a request, so existing quick actions follow your current preference. You can [tell Dot where you want updates](https://learn.chatgpt.com/docs/dots/channels#slack), but the extension cannot enforce the channel, mute ChatGPT notifications or guarantee silence. If Dot treats the message as external, check that **Send From** matches the address on the ChatGPT account that owns your dot.

## Choose what to send

- **Selection to Dot** reads the text you selected in the front app when the command opens. If no text is available, select it again and check Raycast’s Accessibility permission.
- **Screenshot to Dot** hides Raycast while you drag a rectangle around part of the screen. Allow screen recording for Raycast if macOS asks. Press **Esc** to cancel the picker. A thumbnail appears above the request. If the window stays hidden, press your usual Raycast launcher hotkey once to return to the preview. Press **⌘ Y** to inspect the original screenshot in Quick Look. Mail attaches the full-resolution PNG.

Both commands check the email address format before they capture anything. If your quick actions fail to load, press **Return** to retry with the same capture. Retrying does not send an email.

The preview and request editor mask both email addresses. To verify the exact sender and recipient, press **⌘ K** in the preview and choose **Show Email Addresses**. The preview hides them again after 15 seconds or when you choose **Hide Email Addresses**. Mail always uses the full addresses. If you share a preview, check the selected text, screenshot and action names separately for personal details.

Use the arrow keys or search to choose a built-in action under **Quick Actions** or a saved one under **My Actions**. When you switch actions, the instruction under **Request for Dot** changes. The quoted text or screenshot stays the same. Check the sender, recipient and reply preference at the bottom of the preview.

**Return sends a built-in or saved action immediately through Apple Mail.** Press **⌘ E** to change the request for this capture only. Press **Esc** to back out before sending.

| Quick action | What does the request ask Dot to do? |
| --- | --- |
| Add to My Notes | Dot should save a note with a short title and the important details. |
| Remind Me | Dot should remind you at the time in **Reminder Time**. The default is tomorrow at 9 AM relative to capture time. |
| Add To-do | Dot should add the next action to your to-do list if the action is clear. |
| Add to Calendar | Dot should create an event once the necessary details are clear. |

To test replies, select **ChatGPT** or **Email**, capture a harmless word and choose **One-Time Request…**. Ask Dot to reply with the word in the image. When you are ready to send a real email, press **⌘ Return**. The message “Apple Mail accepted the request.” only confirms the handoff to Mail. Check whether the word appears in the requested channel.

To test **Silent**, send a harmless selection with **Add to My Notes**. Check your notes later to verify that Dot completed the task. Silence alone cannot confirm completion. Dot’s ability to update your apps depends on its connections and permissions.

## Save and manage quick actions

1. Choose **New Quick Action…** or press **⌘ N** in either capture menu. Give your action a name such as “Summarize in English” and write what Dot should do.
2. Press **⌘ Return** to save the name and request. The menu highlights your new action below the defaults. Both commands keep it for future captures. Saving does not send an email or store the current capture with the action.
3. Check the preview and press **Return** to send the current capture with this action, or press **Esc** to leave without sending.

If you already typed a **One-Time Request…** or edited a request with **⌘ E**, check **Save as a new quick action** and enter a name. The form now saves a new action and leaves the original unchanged.

Open **Manage Quick Actions…** from the same menu. Changes apply to both commands. Press **Esc** to return to the capture.

- Select a saved action and press **Return** to edit it. Press **⌘ Return** to save your changes.
- Select a saved action and press **⌃ X** or choose **Delete Quick Action** from **⌘ K**. Confirm the deletion to remove it.
- Select a default action and press **Return** to hide it. Press **Return** again to restore it.

You can also highlight a saved action in the capture menu and press **⌘ ⇧ E** to edit it or **⌃ X** to delete it.

## What happens to my data?

The extension keeps saved action names and instructions in Raycast’s local storage. Selected text goes into the email body as quoted material. A screenshot becomes a PNG attachment. The extension checks that the previewed image is unchanged before handing it to Mail. It accepts screenshots up to 10 MiB and 64 million pixels.

The extension removes the temporary PNG after Mail accepts the request or the preview closes. If a session ends unexpectedly, the next screenshot command clears pending images older than 30 minutes.

Mail may open and keep copies in Drafts, Outbox or Sent. Your email provider and Dot receive the message when Mail sends it. The extension checks for a matching sender, a single recipient and the expected attachment count. If a check fails, review your Mail account, signature and automatic Cc or Bcc settings. If Mail does not confirm the send, check Outbox and Sent before retrying. The extension never retries automatically.

## Icon

This independent extension uses the [default Dot avatar from ChatGPT Learn](https://learn.chatgpt.com/images/codex/dots/default-dot.svg).
