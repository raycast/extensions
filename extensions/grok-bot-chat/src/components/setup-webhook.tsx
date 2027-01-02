import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { loadWebhooks, removeBotWebhook, saveBotWebhook } from "../lib/storage";
import type { Bot } from "../lib/types";

export function SetupWebhookForm(props: { bot: Bot; onSaved: () => void }) {
  const { bot, onSaved } = props;
  const { pop } = useNavigation();
  const [url, setUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    void loadWebhooks()
      .then((webhooks) => {
        if (!cancelled) setUrl(webhooks[bot.id]?.url ?? "");
      })
      .catch(() => {
        if (!cancelled) setUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [bot.id]);

  async function onSubmit(values: { url?: string; key?: string }) {
    const result = await saveBotWebhook(bot.id, values.url ?? url, values.key ?? "");
    if (result === "invalid") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter a webhook URL and key.",
        message: "Use an http or https URL. Leave the key blank to keep the saved key.",
      });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: "Webhook saved", message: "The key stays hidden." });
    onSaved();
    pop();
  }

  return (
    <Form
      navigationTitle="Set up Webhook"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Webhook" onSubmit={onSubmit} />
          {bot.hasWebhook ? (
            <Action
              title="Remove Webhook"
              style={Action.Style.Destructive}
              onAction={async () => {
                await removeBotWebhook(bot.id);
                await showToast({ style: Toast.Style.Success, title: "Webhook removed" });
                onSaved();
                pop();
              }}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description title="Bot" text={bot.name} />
      <Form.TextField id="url" title="Webhook URL" placeholder="https://" value={url} onChange={setUrl} />
      <Form.PasswordField
        id="key"
        title="Key"
        placeholder={bot.hasWebhook ? "Leave blank to keep the saved key" : "Bearer key"}
      />
      {bot.hasWebhook ? (
        <Form.Description title="Saved Key" text="A key is already saved for this bot. It is not shown here." />
      ) : null}
    </Form>
  );
}
