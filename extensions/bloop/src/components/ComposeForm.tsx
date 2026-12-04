import { Action, ActionPanel, Form, Icon, showHUD, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useEffect } from "react";
import * as bloop from "../lib/bloop";
import { parseAddress, prefixed } from "../lib/format";
import type { Email } from "../lib/types";

export type ComposeMode = "new" | "reply" | "reply-all" | "forward";

interface Values {
  from: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  template: string;
  body: string;
  attachments: string[];
  signature: string;
  later: boolean;
  sendAt: Date | null;
}

const titles: Record<ComposeMode, string> = {
  new: "New Email",
  reply: "Reply",
  "reply-all": "Reply All",
  forward: "Forward",
};

/** The signature choice that means "whatever Bloop would use". */
const usual = "";

/**
 * Writing an email: a new one, a reply or a forward. Sending goes through Bloop, so it's in Sent, has
 * Bloop's Undo Send, and uses your signatures and templates.
 */
export function ComposeForm({
  mode,
  email,
  initial,
  onSent,
}: {
  mode: ComposeMode;
  email?: Email;
  /** What a new email starts with, like a template or a recipient. */
  initial?: Partial<Pick<Values, "to" | "cc" | "bcc" | "subject" | "body" | "template" | "from">>;
  onSent?: () => void;
}) {
  const { pop } = useNavigation();
  const isNew = mode === "new";
  const isReply = mode === "reply" || mode === "reply-all";

  const { data: accounts, isLoading: loadingAccounts } = useCachedPromise(bloop.listAccounts, [], { execute: isNew });
  const { data: templates } = useCachedPromise(bloop.listTemplates, [], { execute: isNew });

  const { handleSubmit, itemProps, values, reset, setValue } = useForm<Values>({
    initialValues: { later: false, attachments: [], signature: usual, template: "", ...initial },
    validation: {
      to: (value): string | undefined => (!isReply && !value?.trim() ? "Who should it go to?" : undefined),
      body: (value): string | undefined =>
        isNew && !values.template && !value?.trim() ? "Write something, or pick a template" : undefined,
      sendAt: (value): string | undefined =>
        values.later && (!value || value.getTime() <= Date.now()) ? "Pick a time in the future" : undefined,
    },
    onSubmit: (form) => submit(form, "send"),
  });

  const selected = accounts?.find((one) => one.selected) ?? accounts?.[0];
  // Start from the account Bloop has selected, as Bloop's own new email does, not the first in the list.
  useEffect(() => {
    if (isNew && !values.from && selected) setValue("from", selected.email);
  }, [selected?.email]);

  const account = isNew ? values.from || selected?.email : email?.account;
  const { data: signatures } = useCachedPromise(bloop.listSignatures, [account ?? ""], { execute: !!account });
  // What Bloop adds when nothing else is chosen: on replies its own setting, which can be "none".
  const usualName = isReply ? signatures?.on_replies : "the default";
  const defaultSignature =
    usualName === "the default" || usualName === undefined
      ? signatures?.signatures.find((signature) => signature.default)?.name
      : usualName === "none"
        ? undefined
        : usualName;

  async function submit(submitted: Values, how: "send" | "draft") {
    // A field not on screen yet, like a template still loading, keeps the value it started with.
    const form = { ...values, ...submitted };
    const message: bloop.Message = {
      to: form.to,
      cc: form.cc,
      bcc: form.bcc,
      from: isNew ? form.from : undefined,
      subject: isNew ? form.subject : undefined,
      body: form.body,
      template: form.template || undefined,
      signature: form.signature || undefined,
      sendAt: form.later && form.sendAt ? form.sendAt : undefined,
      attachments: form.attachments,
      markdown: true,
    };
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: how === "draft" ? "Opening draft in Bloop…" : message.sendAt ? "Scheduling…" : "Sending…",
    });
    try {
      let said: string;
      if (how === "draft") {
        said = await bloop.draft(message, isReply && email ? { id: email.id, all: mode === "reply-all" } : undefined);
      } else if (isReply && email) {
        said = await bloop.reply(email.id, mode === "reply-all", message);
      } else if (mode === "forward" && email) {
        said = await bloop.forward(email.id, message);
      } else {
        said = await bloop.send(message);
      }
      if (onSent) {
        toast.style = Toast.Style.Success;
        toast.title = how === "draft" ? "Draft open in Bloop" : message.sendAt ? "Scheduled" : "Sent";
        toast.message = said;
        onSent();
        pop();
      } else {
        await toast.hide();
        reset({
          later: false,
          attachments: [],
          signature: usual,
          template: "",
          to: "",
          cc: "",
          bcc: "",
          subject: "",
          body: "",
        });
        await showHUD(how === "draft" ? "Draft open in Bloop" : message.sendAt ? "✉ Scheduled" : "✉ Sent");
      }
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = how === "draft" ? "Couldn't open the draft" : "Couldn't send";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  const replyingTo = email && isReply ? parseAddress(email.from) : undefined;

  // Bloop's drafts keep only some fields: offer a draft only when it would keep everything set here.
  const draftKeepsAll =
    mode !== "forward" &&
    !values.bcc?.trim() &&
    !values.later &&
    !values.signature &&
    (!isNew || !values.from || values.from === selected?.email) &&
    (!isReply || !values.cc?.trim());

  return (
    <Form
      // Opened from another screen, it says what it is; as a command of its own, Raycast shows the command's name.
      navigationTitle={
        onSent ? (email ? `${titles[mode]}: ${email.subject || "(No Subject)"}` : titles[mode]) : undefined
      }
      isLoading={isNew && loadingAccounts}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={values.later ? "Schedule" : "Send"}
            icon={values.later ? Icon.Clock : Icon.Airplane}
            onSubmit={handleSubmit}
          />
          {draftKeepsAll && (
            <Action.SubmitForm
              title="Open as Draft in Bloop"
              icon={Icon.Pencil}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onSubmit={(form: Values) => submit(form, "draft")}
            />
          )}
        </ActionPanel>
      }
    >
      {email && !isNew && (
        <Form.Description
          title={mode === "forward" ? "Forwarding" : "Replying To"}
          text={`${replyingTo ? replyingTo.name : parseAddress(email.from).name} — ${prefixed(mode === "forward" ? "Fwd" : "Re", email.subject)}`}
        />
      )}
      {mode === "reply-all" && email && (
        <Form.Description
          title="Goes To"
          text={`The sender (or the address they asked replies to go to), plus everyone else it was sent or copied to: ${email.to
            .map((to) => parseAddress(to).name)
            .join(", ")}, and anyone on Cc.`}
        />
      )}
      {isNew && (
        <Form.Dropdown title="From" {...itemProps.from}>
          {(accounts ?? []).map((one) => (
            <Form.Dropdown.Item
              key={one.email}
              value={one.email}
              title={one.name ? `${one.name} <${one.email}>` : one.email}
            />
          ))}
          {/* A template can send from an alias, which isn't an account of its own. */}
          {initial?.from && !accounts?.some((one) => one.email === initial.from) && (
            <Form.Dropdown.Item value={initial.from} title={initial.from} />
          )}
        </Form.Dropdown>
      )}
      {!isReply && <Form.TextField title="To" placeholder="ada@example.com, grace@example.com" {...itemProps.to} />}
      <Form.TextField title="Cc" placeholder="Optional" {...itemProps.cc} />
      <Form.TextField title="Bcc" placeholder="Optional" {...itemProps.bcc} />
      {isNew && <Form.TextField title="Subject" placeholder="What it's about" {...itemProps.subject} />}
      {isNew && templates && templates.templates.length > 0 && (
        <Form.Dropdown title="Template" {...itemProps.template}>
          <Form.Dropdown.Item value="" title="None" />
          {templates.templates.map((template) => (
            <Form.Dropdown.Item key={template.template_id} value={template.template_id} title={template.name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextArea
        title={mode === "forward" ? "Note" : "Message"}
        placeholder={
          values.template
            ? "Optional: the template is used when this is empty"
            : "Markdown works: **bold**, _italic_, lists, links"
        }
        enableMarkdown
        {...itemProps.body}
      />
      <Form.FilePicker
        title="Attachments"
        allowMultipleSelection
        canChooseDirectories={false}
        {...itemProps.attachments}
      />
      <Form.Dropdown
        title="Signature"
        info="The sign-off Bloop adds at the end of the email. Set them up in Bloop.email → Settings."
        {...itemProps.signature}
      >
        <Form.Dropdown.Item
          value={usual}
          title={
            defaultSignature
              ? `${defaultSignature} (Default)`
              : usualName === "none"
                ? "Default: none on replies"
                : "Default"
          }
        />
        {(signatures?.signatures ?? [])
          .filter((signature) => signature.name !== defaultSignature)
          .map((signature) => (
            <Form.Dropdown.Item key={signature.name} value={signature.name} title={signature.name} />
          ))}
        <Form.Dropdown.Item value="none" title="No Signature" />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Checkbox label="Send later" {...itemProps.later} />
      {values.later && <Form.DatePicker title="Send At" {...itemProps.sendAt} />}
    </Form>
  );
}
