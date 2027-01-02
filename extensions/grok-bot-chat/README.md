# Grok Bot Chat

Send a message to a Grok Bot without leaving Raycast, and review recent messages when this Mac already has them.

Quick Message types the message in the Raycast search bar and sends it to your primary bot only. Chat with Grok Bot is where you pick any bot, filter the list, read the latest cached messages, and save a webhook. If you already typed a message, Enter sends it to the selected bot. When a webhook is configured, the message is sent in the background. Otherwise Grok Bot opens with the text filled in, and you send it there.

This extension does not press Return for you, so it does not ask for Accessibility or Automation access.

## Quick Message Grok Bot

Sends a message directly to your primary Grok Bot from the Raycast search bar. The only argument is **Message**. There is no bot argument and no intermediate screen.

1. Open Raycast and choose Quick Message Grok Bot.
2. Type the message in **Message**.
3. If the primary bot webhook is set, Raycast shows **Message sent to Grok Bot** after the webhook accepts the request. The bot's reply shows up in its chat. A 200 response means the routine accepted the request, not that the work is finished.
4. Without a webhook, Grok Bot opens with the message filled in for your primary bot. Press Return there to send it. A message longer than 1,000 characters is copied to the clipboard instead, and no link is opened.

A link without a bot ID uses your primary bot, and it does nothing until one is set. If you do not have a primary bot, Grok Bot shows **Introducing your primary Bot**. Choose **Create primary Bot**, or choose an existing bot and confirm. The primary bot is marked with a star in the sidebar. To change it later, right-click it and choose **Replace with different Bot**.

To message a bot that is not your primary bot, use Chat with Grok Bot.

## Chat with Grok Bot

You can pass two optional arguments from the Raycast search bar:

- **Message** is the text to send. Leave it empty to pick a bot and write the message in the form.
- **Bot (optional)** filters the list as soon as the command opens. Leave it empty to see every bot, then move with Down arrow or type in the search bar to filter.

When **Message** is filled in, the section subtitle shows a short preview and says that Enter sends it. Enter on a bot sends that text immediately. **Edit Message Before Sending** (⌘⇧↩) opens the form when you want to change the text or the send method first.

When **Message** is empty, **Send Message** opens the form.

The list shows each bot's name, a preview of the latest cached message, and unread or pinned status when that information is in the local cache.

- **Send Message** sends the message you already typed, or opens the form when you have not typed one yet.
- **Show Recent Messages** opens the cached thread when one is available.
- **Open Chat in Grok Bot** opens that bot's chat.
- **Set up Webhook** saves a routine webhook for that bot. The key is never shown again.
- **Add Bot** saves a name and ID on this Mac. **Remove Bot** removes only that saved entry.
- **Reload Bots** reads the list again.
- **Copy Bot ID** copies the ID.

To copy a bot ID in Grok Bot, click the bot's name, choose **Share**, then **Copy link**. The ID is the last part of the link. You can paste the whole link into **Add Bot**.

## Webhooks

A webhook sends in the background and does not open Grok Bot. Ask the bot for a webhook trigger, open the routine, and copy the URL and the key.

- For your primary bot, set **Primary Bot Webhook URL** and **Primary Bot Webhook Key** in the extension preferences. Quick Message always uses those, because it only talks to the primary bot.
- For a bot in Chat with Grok Bot, select it and choose **Set up Webhook**. Enter uses that webhook when **Default Send Method** is Webhook.

The request is an HTTP POST with `Authorization: Bearer <key>` and a JSON body `{ "message": "..." }`. The key stays in Raycast password storage or in this extension's local storage. It is not written to the command output, and the form never fills it back in.

If the webhook does not accept the request, check that the routine is not paused, the key is current, and the hourly limits have not been reached. Grok Bot documents 300 runs an hour across your routines and 200 an hour for one routine. In the form, the message you typed stays so you can try again. Enter on a drafted message does not open that form.

**Default Send Method** chooses how Chat with Grok Bot sends when that bot has a webhook. That includes Enter on a message you already typed, and the starting option in **Send via**. Quick Message uses the primary bot webhook whenever it is configured, and otherwise opens a prompt link for the primary bot.

## Prompt links

Without a webhook, the extension opens `grokbot://app/v1/prompt`. The link includes the bot ID when one is known. The text is limited to 1,000 characters. A longer message is copied to the clipboard, and a shortened link is not opened. In Chat with Grok Bot, the chat still opens so you can paste.

The text is placed in the message box only when that box is empty. It is not sent until you send it.

## Where the bot list comes from

Grok Bot does not publish an API for listing bots or reading messages. When the app is installed, this extension tries to read the cache in `~/Library/Application Support/Grok Bot`. Set **Grok Bot Data Folder** only if your cache lives somewhere else. The read is strict: this extension never writes in that folder, never sends the cache over the network, and never shows stand-in bots when the files cannot be read.

The cache format is not documented. After a Grok Bot update, the list can fail. You then see **Couldn't load your Grok Bots**, with **Reload Bots** and **Add Bot**. If Grok Bot is not installed, you see **Grok Bot is not installed** and a link to the download page: https://grok.com/bot/download

Bots you add by hand have no cached preview and no unread count.

## Privacy

Webhook keys and message text are used only to deliver what you send. There is no analytics and no telemetry. Nothing in this extension is sent anywhere except to a webhook URL you configured.

## Development

```bash
npm install
npm run dev
npm run build
npm run lint
npm test
```

Requires macOS, Raycast, and Node.js.
