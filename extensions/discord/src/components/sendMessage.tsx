import { showToast, Toast, Form, ActionPanel, Action, Icon } from "@raycast/api";
import { DiscordAPIError, WebhookClient, MessageEmbed } from "discord.js";

interface WebhookFormValues {
  userName: string;
  message: string;
  enableEmbed: boolean;
  embeddedMessage: string;
  embeddedTitle: string;
}

export function composeMessage(url: string, name = "Send Message") {
  let isSending = false;

  const handleSubmit = async (values: WebhookFormValues) => {
    if (isSending) return;

    if (values.message.length < 1) {
      showToast({ title: "Error", message: "Message cannot be empty", style: Toast.Style.Failure });
      return;
    }

    if (values.enableEmbed && (values.embeddedTitle?.length < 1 || values.embeddedMessage?.length < 1)) {
      showToast({
        title: "Embedd is Enabled!",
        message: "Embedded message must have a title and content",
        style: Toast.Style.Failure,
      });
      return;
    }

    isSending = true;
    const toast = await showToast({ title: "Sending Message", style: Toast.Style.Animated });

    try {
      const client = new WebhookClient({ url: url });

      if (values.enableEmbed) {
        const embed = new MessageEmbed().setTitle(values.embeddedTitle).setDescription(values.embeddedMessage);
        await client.send({
          content: values.message,
          username: values.userName,
          embeds: [embed],
        });
      } else {
        await client.send({
          content: values.message || ".",
          username: values.userName,
        });
      }

      toast.style = Toast.Style.Success;
      toast.title = "Message Sent";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Message Not Sent";
      if (error instanceof DiscordAPIError) {
        // Discord puts the actual reason on the second line
        toast.message = error.message.replace(/\n/g, " ");
      } else if ((error as { code?: string }).code === "WEBHOOK_URL_INVALID") {
        toast.message = "The webhook URL is not valid";
      } else {
        // Connection errors contain the webhook URL, which is a secret
        toast.message = "Could not reach Discord";
      }
    } finally {
      isSending = false;
    }
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
      navigationTitle={"Send Message to " + name}
    >
      <Form.TextField id="userName" placeholder="Raydis" defaultValue="Raydis" title="User Name" storeValue />
      <Form.TextArea id="message" placeholder="Unleash your inner Shakespeare" title="Message" defaultValue="" />

      <Form.Separator />
      <Form.TextField id="embeddedTitle" placeholder="Embedded Title" defaultValue="" title="Title" storeValue />
      <Form.TextArea id="embeddedMessage" placeholder="Embedded Message" title="Content" defaultValue="" />
      <Form.Checkbox id="enableEmbed" label="Embed Message" />
    </Form>
  );
}
