import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { validateManualBot } from "../lib/bot-id";
import { saveManualBot } from "../lib/storage";

export function AddBotForm(props: { onAdded: () => void }) {
  const { pop } = useNavigation();

  async function onSubmit(values: { name?: string; botId?: string }) {
    const bot = validateManualBot(values.name ?? "", values.botId ?? "");
    if (!bot) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter a name and a bot ID.",
        message: "Paste the bot ID, or the share link from the bot's name menu.",
      });
      return;
    }
    await saveManualBot(bot);
    await showToast({ style: Toast.Style.Success, title: "Bot saved", message: bot.name });
    props.onAdded();
    pop();
  }

  return (
    <Form
      navigationTitle="Add Bot"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Bot" onSubmit={onSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="Ada" />
      <Form.TextField id="botId" title="Bot ID" placeholder="Bot ID or share link" />
      <Form.Description
        title="Bot ID"
        text="In Grok Bot, click the bot's name, choose Share, then Copy link. Paste that link or the ID at the end of it."
      />
    </Form>
  );
}
