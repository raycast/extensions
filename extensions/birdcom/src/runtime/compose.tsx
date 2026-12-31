import { isSMSCapacityTest } from "./presentation";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  open,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { channels, route, type Channel } from "./catalog";
import { display, displayAddress, FieldError, formBody, readPath, validateContent } from "./forms";
import { InputActions, InputFields } from "./fields";
import { composerFields, defaultComposeValues, messageModes, primaryField, validateMessageContent } from "./composer";
import { dashboardMessagesUrl, resolveReceiptDashboardUrl } from "./dashboard";
import { loadFiles, validateEmailSize } from "./attachments";
import { plainText, reviewMarkdown } from "./review";
import { MessageDetail } from "./messages";
import { APIResponse, channelIcons, StatusMetadata } from "./ui";
import { birdRequest } from "./auth";
import { sendMessage, SendReconciliationError } from "./send";
import type { Field, Values } from "./types";

export function SendForm({
  channel,
  initialValues = {},
  onSent,
  root = false,
}: {
  channel: Channel;
  initialValues?: Values;
  onSent?: () => void;
  /** Rendered as the command root, where Raycast shows the command title. */
  root?: boolean;
}) {
  const operation = route(`${channel}.send`);
  const [mode, setMode] = useState(
    initialValues["template.id"] ? "template" : channel === "email" ? "message" : "text",
  );
  const template = mode === "template";
  const [advanced, setAdvanced] = useState(false);
  const {
    values,
    reset: setValues,
    itemProps,
    setValidationError,
    handleSubmit,
  } = useForm<Values>({
    initialValues: defaultComposeValues(channel, initialValues, getPreferenceValues<Preferences>().default_email_from),
    validation: Object.fromEntries(
      operation.body
        .filter((field) => field.required && field.kind !== "object" && field.const === undefined)
        .map((field) => [field.name, FormValidation.Required]),
    ),
    onSubmit: review,
  });
  const [loading, setLoading] = useState(false);
  const lock = useRef(false);
  const { push } = useNavigation();
  const channelInfo = channels.find((item) => item.id === channel)!;
  const pickers = operation.pickers;
  const applicable = composerFields(operation, channel, mode, values);

  const optional = (field: Field) =>
    !field.required &&
    (!primaryField(field) ||
      (channel === "sms" && field.name === "subject") ||
      ["cc", "bcc", "reply_to", "html", "attachments", "tags", "media_urls"].includes(field.name));
  const main = applicable.filter((field) => !optional(field));
  const additional = applicable.filter(optional);
  const shown = advanced ? applicable : main;
  const addresses = new Set(["from", "to", "cc", "bcc", "reply_to"]);
  const extras = new Set(["attachments", "tags"]);

  async function review() {
    if (lock.current) return;
    lock.current = true;
    setLoading(true);
    setValues(values);
    const toast = await showToast(Toast.Style.Animated, "Preparing Message");
    try {
      // Collapsing optional controls changes presentation, never the reviewed payload.
      const body = formBody(applicable, await loadFiles(applicable, values));
      validateContent(operation, body);
      if (channel === "email") validateEmailSize(body);
      validateMessageContent(channel, body);
      const workspace = await birdRequest(route("workspace.get"));
      if (typeof workspace.id !== "string" || !workspace.id)
        throw new Error("Bird did not identify the workspace. Reconnect with workspace read permission.");
      let templateName: string | undefined;
      if (template) {
        const selected = route(channelInfo.templates.replace(/\.list$/, ".get"));
        const templateRecord = await birdRequest(
          selected,
          {
            path: {
              [selected.pathFields[0].name]: (body.template as Values).id,
            },
          },
          workspace.id,
        );
        templateName = String(templateRecord.name || (body.template as Values).id);
        if (templateRecord.status !== "active") throw new FieldError("template.id", "Choose an active template.");
        // Bird's built-in SMS/WhatsApp templates choose their sender and reject an override.
        if (
          (channel === "sms" || channel === "whatsapp") &&
          typeof templateRecord.slug === "string" &&
          templateRecord.slug.startsWith("bird_")
        )
          delete body.from;
      }
      push(
        <SendReview
          operationName={operation.name}
          templateName={templateName}
          workspace={{
            id: workspace.id,
            name: String(workspace.name || workspace.id),
          }}
          body={body}
          onSent={onSent}
        />,
      );
      toast.hide();
    } catch (error) {
      if (error instanceof FieldError) {
        setValidationError(error.field, error.message);
        setAdvanced(true);
      }
      toast.hide();
      await showFailureToast(error, { title: "Could Not Prepare Message" });
      return false;
    } finally {
      lock.current = false;
      setLoading(false);
    }
  }

  return (
    <Form
      navigationTitle={root ? undefined : `Send ${channelInfo.title}`}
      isLoading={loading}
      actions={
        <ActionPanel>
          {/* Native submissions omit collapsed fields and structured editor state. */}
          <Action.SubmitForm title="Review Message" icon={Icon.Eye} onSubmit={() => handleSubmit(values)} />
          <InputActions fields={shown} values={values} setValues={setValues} />
        </ActionPanel>
      }
    >
      <InputFields
        fields={main.filter((field) => addresses.has(field.name))}
        values={values}
        setValues={setValues}
        itemProps={itemProps}
        pickers={pickers}
      />
      <Form.Separator />
      <Form.Dropdown
        id="contentMode"
        title="Message Type"
        value={mode}
        onChange={(value) => {
          setMode(value);
          setValues(values);
        }}
      >
        {messageModes(operation, channel).map((item) => (
          <Form.Dropdown.Item key={item.id} value={item.id} title={item.title} />
        ))}
      </Form.Dropdown>
      {channel === "amb" && mode === "interactive" && (
        <Form.Dropdown
          id="appleInteractiveType"
          title="Interactive Message"
          value={String(values.appleInteractiveType ?? "list_picker")}
          onChange={(next) => setValues({ ...values, appleInteractiveType: next })}
        >
          {[
            ["list_picker", "List Picker"],
            ["quick_reply", "Quick Replies"],
            ["event", "Event"],
            ["dynamic", "Form"],
            ["imessage_app", "iMessage App"],
          ]
            .filter(([name]) =>
              operation.body
                .find((field) => field.name === "interactive")
                ?.fields?.some((field) => field.name === name),
            )
            .map(([name, title]) => (
              <Form.Dropdown.Item key={name} value={name} title={title} />
            ))}
        </Form.Dropdown>
      )}
      <InputFields
        fields={main.filter((field) => !addresses.has(field.name) && !extras.has(field.name))}
        values={values}
        setValues={setValues}
        itemProps={itemProps}
        pickers={pickers}
        advanced
      />
      <Form.Separator />
      <InputFields
        fields={main.filter((field) => extras.has(field.name))}
        values={values}
        setValues={setValues}
        itemProps={itemProps}
        pickers={pickers}
      />
      <Form.Checkbox
        id="advanced"
        title="More Options"
        label={
          channel === "email"
            ? template
              ? "CC, BCC, attachments and more"
              : "CC, BCC, HTML, attachments and more"
            : "Show additional fields"
        }
        value={advanced}
        onChange={setAdvanced}
      />
      {advanced && (
        <InputFields
          fields={additional}
          values={values}
          setValues={setValues}
          itemProps={itemProps}
          pickers={pickers}
          advanced={advanced}
        />
      )}
    </Form>
  );
}

function SendReview({
  operationName,
  templateName,
  workspace,
  body,
  onSent,
}: {
  operationName: string;
  templateName?: string;
  workspace: { id: string; name: string };
  body: Values;
  onSent?: () => void;
}) {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [expired, setExpired] = useState<string>();
  const lock = useRef(false);
  const { push, pop } = useNavigation();
  const channel = channels.find((item) => operationName === `${item.id}.send`)!;
  async function send(startNew = false) {
    if (lock.current || sent) return;
    lock.current = true;
    setSending(true);
    const toast = await showToast(Toast.Style.Animated, "Sending Message");
    try {
      const result = await sendMessage(route(operationName), body, workspace.id, startNew);
      setSent(true);
      toast.style = Toast.Style.Success;
      toast.title = "Message Accepted";
      // A failed list refresh must not misreport an accepted send.
      Promise.resolve()
        .then(() => onSent?.())
        .catch(() => undefined);
      push(<SendReceipt channel={channel.id} workspaceId={workspace.id} body={body} result={result} />);
    } catch (error) {
      if (error instanceof SendReconciliationError) setExpired(error.storageKey);
      toast.hide();
      await showFailureToast(error, { title: "Message Not Confirmed" });
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  return (
    <Detail
      navigationTitle="Review Message"
      isLoading={sending}
      markdown={reviewMarkdown(body)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Workspace" text={workspace.name} />
          <Detail.Metadata.Label title="Channel" text={channel.title} icon={channelIcons[channel.id]} />
          <Detail.Metadata.Label title="Message Type" text={body.template ? "Template" : "Message"} />
          {templateName && <Detail.Metadata.Label title="Template" text={templateName} />}
          {body.conversation_id != null && (
            <Detail.Metadata.Label title="Conversation" text={String(body.conversation_id)} />
          )}
          {Array.isArray(body.attachments) && body.attachments.length > 0 && (
            <Detail.Metadata.Label title="Attachments" text={String(body.attachments.length)} />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.TagList title="Request">
            <Detail.Metadata.TagList.Item
              text={sent ? "Accepted" : expired ? "Check Earlier Send" : sending ? "Sending" : "Ready for Review"}
              color={expired ? Color.Orange : Color.SecondaryText}
            />
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {expired && (
            <Action
              title="Start a New Send"
              icon={Icon.ArrowUp}
              onAction={async () => {
                if (
                  await confirmAlert({
                    title: "Send This Message Again?",
                    message: "Check delivery in Bird first. The earlier message may already have been sent.",
                    primaryAction: {
                      title: "Start New Send",
                      style: Alert.ActionStyle.Destructive,
                    },
                  })
                ) {
                  setExpired(undefined);
                  await send(true);
                }
              }}
            />
          )}
          {!sent && !expired && !sending && <Action title="Send Message" icon={Icon.ArrowUp} onAction={() => send()} />}
          {!sent && !sending && <Action title="Edit Message" icon={Icon.Pencil} onAction={pop} />}
          <Action.OpenInBrowser
            title="Check Delivery in Bird"
            shortcut={Keyboard.Shortcut.Common.Open}
            url={dashboardMessagesUrl(channel.id, workspace.id)}
          />
        </ActionPanel>
      }
    />
  );
}

// Acceptance is a receipt for processing, not proof of delivery.
export function SendReceipt({
  channel,
  workspaceId,
  body,
  result,
}: {
  channel: Channel;
  workspaceId?: string;
  body: Values;
  result: Values;
}) {
  const channelInfo = channels.find((item) => item.id === channel)!;
  const capacityTest = isSMSCapacityTest(channel, result);
  const text = display(readPath(body, "text.body") || body.text);
  const preview = text.length > 240 ? text.slice(0, 240) + "…" : text;
  const id = typeof result.id === "string" && result.id !== "" ? result.id : undefined;
  const openingDashboard = useRef(false);
  const unmountController = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    unmountController.current = controller;
    return () => controller.abort();
  }, []);
  return (
    <Detail
      navigationTitle="Message Accepted"
      markdown={[
        "# Message Accepted",
        capacityTest
          ? "Bird accepted this capacity-test request. It will not be sent or charged, and no delivery record will be created."
          : "Bird accepted your message for processing. Check delivery status for the latest result.",
        body.subject ? `## ${plainText(body.subject)}` : "",
        preview ? plainText(preview) : body.template ? "Your template message is being processed." : "",
      ]
        .filter(Boolean)
        .join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Channel" text={channelInfo.title} icon={channelIcons[channel]} />
          <StatusMetadata title="Request" value="accepted" />
          {result.status != null && <StatusMetadata title="Status at Acceptance" value={result.status} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="To" text={displayAddress(body.to)} />
          {body.from != null && <Detail.Metadata.Label title="From" text={displayAddress(body.from)} />}
          {id && <Detail.Metadata.Label title="Message ID" text={id} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {id && !capacityTest && (
              <Action.Push
                title="Check Delivery Status"
                icon={Icon.ArrowClockwise}
                target={<MessageDetail channel={channel} record={result} templates={false} workspaceId={workspaceId} />}
              />
            )}
            <Action.Push
              title="View Submitted Message"
              icon={Icon.Document}
              target={
                <Detail navigationTitle="Submitted Message" markdown={reviewMarkdown(body, "Submitted Message")} />
              }
            />
            {channel === "email" || capacityTest || !id ? (
              <Action.OpenInBrowser
                title="Open Bird Dashboard"
                shortcut={Keyboard.Shortcut.Common.Open}
                url={dashboardMessagesUrl(channel, workspaceId, capacityTest ? undefined : result)}
              />
            ) : (
              <Action
                title="Open Bird Dashboard"
                icon={Icon.Globe}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={async () => {
                  if (openingDashboard.current) return;
                  openingDashboard.current = true;
                  const signal = unmountController.current?.signal;
                  const toast = await showToast(Toast.Style.Animated, "Opening Bird Dashboard");
                  try {
                    const url = await resolveReceiptDashboardUrl({
                      channel,
                      workspaceId,
                      result,
                      capacityTest,
                      signal,
                      fetchMessage: (targetChannel, messageId, expectedWorkspace) => {
                        const getOp = route(`${targetChannel}.get`);
                        const probeSignal = signal
                          ? AbortSignal.any([signal, AbortSignal.timeout(4_000)])
                          : AbortSignal.timeout(4_000);
                        return birdRequest(
                          getOp,
                          {
                            path: { [getOp.pathFields[0].name]: messageId },
                            signal: probeSignal,
                          },
                          expectedWorkspace,
                        );
                      },
                    });
                    if (signal?.aborted) return;
                    await open(url);
                    await toast.hide();
                  } catch (error) {
                    await toast.hide();
                    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) return;
                    await showFailureToast(error, { title: "Could Not Open Bird Dashboard" });
                  } finally {
                    openingDashboard.current = false;
                  }
                }}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            {id && (
              <Action.CopyToClipboard title="Copy Message ID" shortcut={Keyboard.Shortcut.Common.Copy} content={id} />
            )}
            <Action.Push title="View API Response" icon={Icon.Code} target={<APIResponse value={result} />} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
