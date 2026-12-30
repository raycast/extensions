import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  getFrontmostApplication,
  getSelectedFinderItems,
  getSelectedText,
  Icon,
  popToRoot,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { isHeldMessage } from "shipmail";
import { useRef, type ReactElement } from "react";

import { AccountActions } from "./components/account-actions";
import { SessionGate } from "./components/session-gate";
import { useDiskData } from "./lib/cache";
import { showFailure } from "./lib/errors";
import { addressError, parseAddresses, recipientFields } from "./lib/addresses";
import { listMailboxes, type MailboxRef } from "./lib/mail";
import { sendAttempt, type SendAttempt } from "./lib/send-attempt";
import type { Session, ViewSession } from "./lib/session";

const FINDER_BUNDLE_ID = "com.apple.finder";
const CONFIRM_ABOVE_RECIPIENTS = 10;

class SendCancelled extends Error {}

type Values = {
  readonly from: string;
  readonly to: string;
  readonly cc: string;
  readonly subject: string;
  readonly body: string;
  readonly files: string[];
};

type Prepared = {
  readonly mailbox: MailboxRef;
  readonly to: string[];
  readonly cc?: string[];
  readonly subject: string;
  readonly text: string;
  readonly staged_attachment_ids?: string[];
};

async function selection(): Promise<Initial> {
  // Finder keeps its selection after it loses focus, and getSelectedFinderItems still returns it, so
  // files are attached only when Compose was opened from Finder. Otherwise an old selection would be
  // attached without the person asking.
  const fromFinder = await getFrontmostApplication()
    .then((app) => app.bundleId === FINDER_BUNDLE_ID)
    .catch(() => false);
  const [text, files] = await Promise.all([
    getSelectedText().catch(() => ""),
    fromFinder ? getSelectedFinderItems().catch(() => []) : Promise.resolve([]),
  ]);
  return { text, files: files.map((item) => item.path) };
}

async function stageFiles(session: Session, mailboxId: string, paths: readonly string[]): Promise<string[]> {
  const staged = await Promise.all(
    paths.map(async (path) =>
      session.client.mailboxes.stageAttachment(mailboxId, { filename: basename(path), data: await readFile(path) }),
    ),
  );
  return staged.map((attachment) => attachment.id);
}

async function prepareMessage(session: Session, mailboxes: readonly MailboxRef[], values: Values): Promise<Prepared> {
  const mailbox = mailboxes.find((entry) => entry.id === values.from);
  if (!mailbox) throw new Error("Choose a sender.");
  const toast =
    values.files.length > 0 ? await showToast({ style: Toast.Style.Animated, title: "Uploading attachments" }) : null;
  const stagedIds = await stageFiles(session, mailbox.id, values.files);
  toast?.hide();
  return {
    mailbox,
    ...recipientFields(values),
    subject: values.subject,
    text: values.body,
    ...(stagedIds.length > 0 ? { staged_attachment_ids: stagedIds } : {}),
  };
}

function ComposeForm(props: {
  readonly session: ViewSession;
  readonly mailboxes: readonly MailboxRef[];
  readonly initial: Initial;
}): ReactElement {
  const { session, mailboxes } = props;
  const attempt = useRef<SendAttempt<Prepared>>(undefined);
  const { handleSubmit, itemProps, values } = useForm<Values>({
    initialValues: {
      from: mailboxes[0]?.id ?? "",
      to: "",
      cc: "",
      subject: "",
      body: props.initial.text,
      files: [...props.initial.files],
    },
    validation: {
      from: (value) => (mailboxes.some((mailbox) => mailbox.id === value) ? undefined : "Choose a sender"),
      to: (value) => addressError(value, true),
      cc: (value) => addressError(value, false),
    },
    onSubmit: (submitted) => send(submitted),
  });

  async function confirmedPrepare(submitted: Values) {
    const recipients = parseAddresses(submitted.to).length + parseAddresses(submitted.cc).length;
    if (
      recipients > CONFIRM_ABOVE_RECIPIENTS &&
      !(await confirmAlert({
        title: `Send to ${recipients} recipients?`,
        message: "Everyone in To and Cc sees the other addresses.",
        primaryAction: { title: "Send", style: Alert.ActionStyle.Default },
      }))
    ) {
      throw new SendCancelled();
    }
    return prepareMessage(session, mailboxes, submitted);
  }

  async function send(submitted: Values) {
    const current = sendAttempt(attempt, JSON.stringify(submitted), () => confirmedPrepare(submitted), randomUUID);
    try {
      const { mailbox, ...message } = await current.prepared;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending" });
      const result = await session.client.messages.send(
        { ...message, mailbox_id: mailbox.id },
        { idempotencyKey: current.idempotencyKey },
      );
      toast.style = Toast.Style.Success;
      toast.title = isHeldMessage(result) ? "Held for review before sending" : "Sent";
      await popToRoot({ clearSearchBar: true });
    } catch (error) {
      if (error instanceof SendCancelled) return;
      await showFailure("Could not send the email", error, { permission: "send_mail", session });
    }
  }

  async function saveDraft() {
    try {
      const { mailbox, ...draft } = await prepareMessage(session, mailboxes, values);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving draft" });
      await session.client.mailboxes.createInboxDraft(mailbox.id, draft);
      toast.style = Toast.Style.Success;
      toast.title = `Draft saved in ${mailbox.email}`;
      await popToRoot({ clearSearchBar: true });
    } catch (error) {
      await showFailure("Could not save the draft", error, { permission: "compose_drafts", session });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send" icon={Icon.Airplane} onSubmit={handleSubmit} />
          <Action
            title="Save Draft"
            icon={Icon.SaveDocument}
            shortcut={Keyboard.Shortcut.Common.Save}
            onAction={saveDraft}
          />
          <AccountActions command="compose-email" session={session} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="From" {...itemProps.from}>
        {mailboxes.map((mailbox) => (
          <Form.Dropdown.Item key={mailbox.id} value={mailbox.id} title={mailbox.email} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="To" placeholder="Separated by commas" {...itemProps.to} />
      <Form.TextField title="Cc" placeholder="Optional" {...itemProps.cc} />
      <Form.TextField title="Subject" placeholder="What it is about" {...itemProps.subject} />
      <Form.TextArea title="Message" placeholder="Write your email" enableMarkdown={false} {...itemProps.body} />
      <Form.FilePicker title="Attachments" allowMultipleSelection canChooseDirectories={false} {...itemProps.files} />
    </Form>
  );
}

type Initial = { readonly text: string; readonly files: readonly string[] };

function Compose(props: { readonly session: ViewSession; readonly initial: Initial }): ReactElement {
  const { session } = props;
  const mailboxes = useDiskData(session, ["mailboxes"], () => listMailboxes(session.client), [], {
    permission: "mail_read",
    session,
  });
  if (mailboxes.isLoading && mailboxes.data.length === 0) return <Form isLoading />;
  return <ComposeForm session={session} mailboxes={mailboxes.data} initial={props.initial} />;
}

// The selection is read before sign-in, which can open the browser and take the focus.
export default function Command(): ReactElement {
  const initial = usePromise(selection);
  return (
    <SessionGate command="compose-email" placeholder={<Form isLoading />}>
      {(session) =>
        initial.isLoading || !initial.data ? <Form isLoading /> : <Compose session={session} initial={initial.data} />
      }
    </SessionGate>
  );
}
