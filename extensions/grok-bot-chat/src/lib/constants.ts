export const PROMPT_CHARACTER_LIMIT = 1000;

export const GROK_BOT_DOWNLOAD_URL = "https://grok.com/bot/download";

export const COPY = {
  quickSent: "Message sent to Grok Bot",
  webhookAccepted: "Request accepted. Check the bot's chat for the reply.",
  botNotFound: "Bot not found",
  notInstalled: "Grok Bot is not installed",
  unreadable: "Couldn't load your Grok Bots",
  addBot: "Add Bot",
  tooLongHud: "Message copied. It is longer than 1,000 characters, so no link was opened.",
  webhookRejectedTitle: "Webhook Was Not Accepted",
  openedGrokBot: "Opened Grok Bot",
} as const;
