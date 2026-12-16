<img src="./media/bird.png" width="64" height="64" alt="Bird" />

# Bird for Raycast

Send email, SMS, WhatsApp, and Apple Messages from Raycast. Track delivery with channel widgets, browse messages and templates, or ask Bird for help in Raycast AI.

![Choose Email, SMS, WhatsApp, or Apple Messages in Bird for Raycast](./media/channels.png)

## Getting started

1. Click **Install Extension** on this page.
2. Open **Connect Workspace** in Raycast.
3. Select **Connect Workspace**, sign in, and choose your workspace.
4. Approve access to the channels you want to use. When your workspace name appears, you're connected. Reopening **Connect Workspace** later shows your workspace connection directly.

You need a Bird account. If you don't have one, [sign up for Bird](https://bird.com/dashboard/signup).

Open **Send Message** to compose a message or **Search Messages** to check recent activity. Configure your senders in the [Bird dashboard](https://bird.com/dashboard) before sending.

Raycast keeps you signed in and refreshes your connection when needed. Use the extension's **Logout** preference to disconnect.

### Optional: use an access key

Prefer an access key? You can use one instead of signing in:

1. Create a key in your workspace's [API keys](https://bird.com/dashboard/w/api-keys) page. Give it workspace read access and permission to read the channels you use. Add send permission for sending and settings read permission for sender and template pickers. See the [API key guide](https://bird.com/docs/guides/authentication) for details.
2. Open **Connect Workspace** > **Access Key Settings** (or **Open Connection Preferences** if you're already signed in) and paste it into **Access Key**.
3. Reopen **Connect Workspace** or choose **Check Connection** to confirm your workspace.

A saved key takes precedence over sign-in. Clear it to switch back to OAuth. Your region is detected automatically.

## Commands

| Command                        | What you can do                                                 |
| ------------------------------ | --------------------------------------------------------------- |
| **Connect Workspace**          | Sign in or check your workspace connection.                     |
| **Send Message**               | Send an email, SMS, WhatsApp, or Apple message.                 |
| **Search Messages**            | Find messages and check their delivery status.                  |
| **Search Templates**           | Find a template and choose **Use Template** to start a message. |
| **Search Apple Conversations** | Find an existing conversation and reply.                        |
| **Search Domains**             | Add sending domains, copy DNS records and check verification.   |
| **Open Dashboard**             | Open your Bird dashboard.                                       |

## Widgets

Track channel performance from Raycast's main window with charts and totals for email, SMS, WhatsApp, and Apple Messages.

| Widget                     | Metrics                                                                          |
| -------------------------- | -------------------------------------------------------------------------------- |
| **Email Metrics**          | Server-accepted recipients, delivery rate, bounces, and accepted sends           |
| **SMS Metrics**            | Delivered messages, delivery rate, failures, and accepted messages               |
| **WhatsApp Metrics**       | Delivered messages, delivery rate, failures, and accepted messages               |
| **Apple Messages Metrics** | Messages handed off to Apple, handoff rate, send failures, and accepted messages |

![Apple Messages handoffs, email recipients accepted by the receiving server, and SMS and WhatsApp deliveries over seven days](./media/widgets.png)

Open **Manage Widgets** in Raycast and add the Bird metrics widgets you want. They use your **Connect Workspace** connection and refresh every five minutes. Click a chart or total to open that channel's **Metrics** page in your connected workspace. Dashboard access uses your browser sign-in and requires analytics permission; an API key that can load a widget does not grant that permission.

Choose **Configure Widget** to report on today, the last seven days, or the last 30 days. Today shows hourly activity. Longer periods show daily activity. Periods include today and use your local timezone. The current hour or day is incomplete.

The default **Trends** view shows blue delivery or handoff lines, red bounce or failure lines, and purple accepted-message lines. Each chart includes its period total. Select **Display** > **Totals** for number cards and delivery or handoff rates.

A small card shows one metric at a time. Use its page controls to see the others. With fewer than four widgets in the row, select a card and press **⌘+** to show more metrics together.

Hover over a total to see the workspace, dates, data freshness, and metric definition. Use **Refresh Metrics** for a fresh read, or **Search `<Channel>` Messages** to open that channel's message list in Raycast.

Totals and rates describe the selected period. Email totals count distinct activity across that period and can differ from the sum of daily chart points.

Email **Server accepted** counts recipients accepted by the receiving server, including recipients that may bounce later. The delivery rate accounts for those later bounces, so it can differ from the raw count. One accepted email send can have multiple recipients. Apple does not provide delivery receipts, so its widget reports **Sent**. Email charts group events by when they occurred. SMS, WhatsApp and Apple charts group messages by when Bird accepted them, including later status updates; their earlier buckets can change as receipts arrive. **N/A** means a rate has no applicable messages in the selected period.

Widgets can refresh an existing sign-in silently. If sign-in expires, choose **Connect Bird**; choosing another workspace when reconnecting updates the shared Bird connection across widgets and native commands. Access-key errors offer **Open Access Key Settings**. Permission errors identify the missing workspace or channel permission. Failed requests show an error instead of zero activity. Raycast saves the last rendered card locally, including its displayed metrics and workspace tooltip.

## Ask Bird

Open **Ask Bird**, or type `@birdcom` in Raycast AI. Sign in, choose a workspace, and approve access. This uses Bird's [MCP server](https://bird.com/docs/ai/mcp-server) and requires Raycast Pro.

Try asking:

- "Which workspace am I connected to?"
- "List my sending domains and their verification status."
- "Show my recent failed SMS messages."
- "Find my WhatsApp templates and help me prepare a message. Do not send it yet."
- "Find my latest Apple Messages conversation and help me draft a reply."

Ask Bird connects separately from the native commands. It has its own workspace and permissions, even if you've already used **Connect Workspace** or saved an access key. Check the workspace in chat before taking action. Use **Manage MCP Servers** to manage or disconnect this connection.

To review each action, set **Permissions** to **Ask** in the chat settings. Keep Bird's **Execute** tool out of **Settings** > **AI** > **Tools** > **Globally Allowed Tools**, and start a new chat after removing an allowance. Choose **Allow** for the request you reviewed, rather than **Always allow**: the same tool handles reads, sends, and other changes.

Check the operation and arguments in each request. The native send-review screen and retry handling do not apply to chat calls. Use **Send Message** for local file attachments.

## Need help?

- **Sign-in says platform.bird.com:** This is Bird's OAuth sign-in domain. Continue with your Bird account.
- **Wrong workspace:** Check for a saved access key, which overrides native OAuth. Native send reviews show the workspace and require a new review if it changes before sending. Ask Bird uses a separate connection.
- **Expired key or missing permissions:** Update the key or reconnect with the permissions you need. Sender and template pickers need read access to channel settings.
- **Message Not Confirmed:** Check delivery before trying again. The request may already have reached Bird.

Native commands don't automatically retry network failures. They retain a reference to an unconfirmed send to prevent duplicate requests, without saving its message body or credentials with that reference. After Bird's three-hour replay window, check delivery before choosing **Start a New Send**. For an unconfirmed SMS sent using an access key, also check delivery before starting a new send: changes to the key's resource restrictions can prevent Bird from recognizing a retry. The same applies if you switch between sign-in and an access key. Native message lists don't cache message content on disk.

[Bird documentation](https://bird.com/docs) · [API key guide](https://bird.com/docs/guides/authentication) · [Bird MCP](https://bird.com/docs/ai/mcp-server) · [Bird integrations](https://bird.com/integrations)

<!--
MIT License

Copyright (c) 2026 Bird

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
-->
