import { Clipboard, closeMainWindow, open, showHUD, showToast, Toast } from "@raycast/api";
import { COPY, GROK_BOT_DOWNLOAD_URL } from "./constants";
import { grokBotAppPaths, pathExists } from "./local-data";
import type { ChatPlan } from "./chat-plan";
import type { QuickPlan } from "./quick-plan";
import { sendWebhook, webhookFailureMessage } from "./webhook";

export async function performQuickPlan(plan: QuickPlan): Promise<void> {
  switch (plan.action) {
    case "empty":
      await showToast({ style: Toast.Style.Failure, title: "Write a message first." });
      return;
    case "webhook":
      await deliverWebhook(plan.target, plan.message, "hud");
      return;
    case "deep-link":
      await openDeepLink(plan.url);
      return;
    case "copy-too-long":
      await copyTooLong(plan.message);
      return;
  }
}

export async function performChatPlan(plan: ChatPlan): Promise<"sent" | "failed"> {
  switch (plan.action) {
    case "empty":
      await showToast({ style: Toast.Style.Failure, title: "Write a message first." });
      return "failed";
    case "webhook":
      return deliverWebhook(plan.target, plan.message, "toast");
    case "deep-link":
      await openDeepLink(plan.url);
      return "sent";
    case "copy-too-long": {
      const copied = await copyTooLong(plan.message, false);
      if (!copied) return "failed";
      try {
        await openExternal(plan.chatUrl);
      } catch {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't open Grok Bot",
          message: "The message is on the clipboard. Open the chat and paste it there.",
        });
        return "failed";
      }
      await showToast({
        style: Toast.Style.Success,
        title: "Message copied",
        message: "It is longer than 1,000 characters, so the chat was opened without a shortened link.",
      });
      return "sent";
    }
  }
}

async function deliverWebhook(
  target: { url: string; key: string },
  message: string,
  success: "hud" | "toast"
): Promise<"sent" | "failed"> {
  const result = await sendWebhook(target, message);
  if (result.ok) {
    if (success === "hud") await showHUD(COPY.quickSent);
    else await showToast({ style: Toast.Style.Success, title: COPY.webhookAccepted });
    return "sent";
  }
  await showToast({
    style: Toast.Style.Failure,
    title: COPY.webhookRejectedTitle,
    message: webhookFailureMessage(result),
  });
  return "failed";
}

async function openDeepLink(url: string): Promise<void> {
  try {
    await openExternal(url);
    await showHUD(COPY.openedGrokBot);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't open Grok Bot",
      message: "Check that Grok Bot is installed. A link without a bot ID does nothing until a primary bot is set.",
    });
  }
}

async function copyTooLong(message: string, announce = true): Promise<boolean> {
  try {
    await Clipboard.copy(message);
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't copy the message." });
    return false;
  }
  if (announce) await showHUD(COPY.tooLongHud);
  return true;
}

export async function openExternal(target: string): Promise<void> {
  await closeMainWindow({ clearRootSearch: true });
  await open(target);
}

export async function openGrokBot(): Promise<void> {
  for (const candidate of grokBotAppPaths()) {
    if (await pathExists(candidate)) {
      await openExternal(candidate);
      return;
    }
  }
  await openExternal(GROK_BOT_DOWNLOAD_URL);
}
