import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useState } from "react";
import * as bloop from "../lib/bloop";
import { parseAddress, shortWhen, snoozeTimes } from "../lib/format";
import type { Email } from "../lib/types";
import { AskForm, SuggestRepliesMenu, SummaryView } from "./BloopAI";
import { ComposeForm } from "./ComposeForm";
import { EmailDetail } from "./EmailDetail";
import { ThreadView } from "./ThreadView";

/**
 * How a list keeps up with a change: `update` is what the list should look like straight away, before
 * Bloop answers, and the list reloads after either way.
 */
export type OnChange = (change: Promise<unknown>, update?: (emails: Email[]) => Email[]) => Promise<void>;

/**
 * How a change is taken back from its toast's Undo button: Bloop's own Undo, which only moves have
 * (archive, trash, junk, a folder, snooze) and only for a few seconds; the opposite change, for what
 * Bloop can't undo (read, flags, labels); or nothing.
 */
export type Undo = "bloop" | { work: () => Promise<string>; update?: (emails: Email[]) => Email[] } | false;

/**
 * Runs a change with a toast that says what happened, with Undo where it can be taken back. Whether it
 * worked: a screen closes only after a change that did, so nothing looks done that wasn't.
 */
export async function perform(
  title: string,
  work: () => Promise<string>,
  onChange: OnChange,
  update?: (emails: Email[]) => Email[],
  undo: Undo = "bloop",
): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    const promise = work();
    await onChange(promise, update);
    const message = await promise;
    toast.style = Toast.Style.Success;
    toast.title = message;
    if (undo) {
      toast.primaryAction = {
        title: "Undo",
        shortcut: { modifiers: ["cmd"], key: "z" },
        onAction: () =>
          undo === "bloop"
            ? perform("Undoing…", bloop.undo, onChange, undefined, false)
            : perform("Undoing…", undo.work, onChange, undo.update, false),
      };
    }
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't do that";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

/**
 * An email that keeps up with what's done to it on its own screen, as the list does, so its menu says
 * "Mark as Unread" once it's read. If Bloop says no, it goes back to how it was.
 */
export function useLiveEmail(email: Email, onChange: OnChange): [Email, OnChange] {
  const [current, setCurrent] = useState(email);
  const live: OnChange = async (change, update) => {
    const before = current;
    if (update) setCurrent((now) => update([now])[0] ?? now);
    try {
      await onChange(change, update);
    } catch (error) {
      setCurrent(before);
      throw error;
    }
  };
  return [current, live];
}

const without = (ids: string[]) => (emails: Email[]) => emails.filter((email) => !ids.includes(email.id));
const patched = (ids: string[], patch: Partial<Email>) => (emails: Email[]) =>
  emails.map((email) => (ids.includes(email.id) ? { ...email, ...patch } : email));

const shortcut = (key: Keyboard.KeyEquivalent, ...modifiers: Keyboard.KeyModifier[]): Keyboard.Shortcut => ({
  modifiers,
  key,
});

interface Props {
  email: Email;
  onChange: OnChange;
  /** The day it's listed under, with only the emails showing, for Mark All as Read and Archive All. */
  group?: { title: string; emails: Email[] };
  /** Shown on the email itself, so going back after it leaves the list. */
  inDetail?: boolean;
  /** List-wide actions, like Refresh and Show Unread Only. */
  listActions?: React.ReactNode;
}

/** Everything you can do to an email: the ⌘K menu on every list and on the email itself. */
export function EmailActions({ email, onChange, group, inDetail, listActions }: Props) {
  const { pop } = useNavigation();
  const ids = [email.id];
  const sender = parseAddress(email.from);
  const leaves = (title: string, work: () => Promise<string>) => async () => {
    if ((await perform(title, work, onChange, without(ids))) && inDetail) pop();
  };

  const siblings = group?.emails ?? [];
  const unreadSiblings = siblings.filter((other) => other.unread);
  const day = group?.title === "Earlier" ? "Earlier" : `from ${group?.title}`;
  // A draft is for finishing in Bloop, so that's what Enter does.
  const isDraft = email.mailbox === "drafts";
  const openAction = (
    <Action
      title={isDraft ? "Finish in Bloop" : "Open in Bloop"}
      icon={isDraft ? Icon.Pencil : Icon.AppWindow}
      shortcut={isDraft ? undefined : shortcut("o", "cmd")}
      onAction={() => perform("Opening…", () => bloop.openInBloop(email.id), onChange, undefined, false)}
    />
  );

  const reading = (
    <ActionPanel.Section>
      {isDraft && openAction}
      {!inDetail && (
        <Action.Push title="Read Email" icon={Icon.Eye} target={<EmailDetail email={email} onChange={onChange} />} />
      )}
      {!isDraft && openAction}
      <Action.Push
        title="View Conversation"
        icon={Icon.SpeechBubble}
        shortcut={shortcut("t", "cmd")}
        target={<ThreadView email={email} onChange={onChange} />}
      />
    </ActionPanel.Section>
  );
  const respond = (
    <ActionPanel.Section title="Respond">
      <Action.Push
        title="Reply"
        icon={Icon.Reply}
        shortcut={shortcut("r", "cmd")}
        target={<ComposeForm mode="reply" email={email} onSent={() => onChange(Promise.resolve())} />}
      />
      <Action.Push
        title="Reply All"
        icon={Icon.Reply}
        shortcut={shortcut("r", "cmd", "shift")}
        target={<ComposeForm mode="reply-all" email={email} onSent={() => onChange(Promise.resolve())} />}
      />
      <Action.Push
        title="Forward"
        icon={Icon.ArrowRight}
        shortcut={shortcut("f", "cmd", "shift")}
        target={<ComposeForm mode="forward" email={email} onSent={() => onChange(Promise.resolve())} />}
      />
      <SuggestRepliesMenu email={email} onSent={() => onChange(Promise.resolve())} />
    </ActionPanel.Section>
  );
  // Bloop's own AI: the one chosen in Bloop's Settings, with no Raycast Pro needed.
  const ai = (
    <ActionPanel.Section title="Bloop AI">
      <Action.Push
        title="Summarize"
        icon={Icon.Stars}
        shortcut={shortcut("y", "cmd")}
        target={<SummaryView email={email} />}
      />
      <Action.Push
        title="Ask About This Email"
        icon={Icon.QuestionMarkCircle}
        shortcut={shortcut("a", "cmd", "shift")}
        target={<AskForm email={email} />}
      />
    </ActionPanel.Section>
  );

  return (
    <ActionPanel title={email.subject || "(No Subject)"}>
      {/* On an open email, Reply is the button in the bar, where a mail client keeps it; in a list, Enter reads. */}
      {inDetail ? respond : reading}
      {inDetail ? reading : respond}
      {ai}

      <ActionPanel.Section title="Organize">
        {email.mailbox !== "archive" && (
          <Action
            title="Archive"
            icon={Icon.Tray}
            shortcut={shortcut("e", "cmd")}
            onAction={leaves("Archiving…", () => bloop.archive(ids))}
          />
        )}
        <Action
          title={email.unread ? "Mark as Read" : "Mark as Unread"}
          icon={email.unread ? Icon.Envelope : Icon.CircleFilled}
          shortcut={shortcut("u", "cmd", "shift")}
          onAction={() =>
            perform(
              "Marking…",
              () => bloop.mark(email.unread ? "read" : "unread", ids),
              onChange,
              patched(ids, { unread: !email.unread }),
              {
                work: () => bloop.mark(email.unread ? "unread" : "read", ids),
                update: patched(ids, { unread: email.unread }),
              },
            )
          }
        />
        <Action
          title={email.flagged ? "Unflag" : "Flag"}
          icon={{ source: Icon.Flag, tintColor: email.flagged ? undefined : Color.Orange }}
          shortcut={shortcut("l", "cmd", "shift")}
          onAction={() =>
            perform(
              email.flagged ? "Unflagging…" : "Flagging…",
              () => bloop.mark(email.flagged ? "unflagged" : "flagged", ids),
              onChange,
              patched(ids, { flagged: !email.flagged }),
              {
                work: () => bloop.mark(email.flagged ? "flagged" : "unflagged", ids),
                update: patched(ids, { flagged: email.flagged }),
              },
            )
          }
        />
        {email.snoozed_until ? (
          <Action
            title="Unsnooze"
            icon={Icon.Alarm}
            shortcut={shortcut("s", "cmd", "shift")}
            onAction={leaves("Bringing back…", () => bloop.unsnooze(ids))}
          />
        ) : (
          <SnoozeMenu ids={ids} onChange={onChange} inDetail={inDetail} />
        )}
        <MoveMenu email={email} onChange={onChange} inDetail={inDetail} />
        <LabelMenu email={email} onChange={onChange} />
        {email.mailbox === "junk" ? (
          <Action
            title="Not Spam"
            icon={Icon.CheckCircle}
            shortcut={shortcut("j", "cmd", "shift")}
            onAction={leaves("Moving to Inbox…", () => bloop.notSpam(ids))}
          />
        ) : (
          <Action
            title="Move to Junk"
            icon={Icon.XMarkTopRightSquare}
            shortcut={shortcut("j", "cmd", "shift")}
            onAction={leaves("Moving to Junk…", () => bloop.junk(ids))}
          />
        )}
        {email.mailbox === "sent" && (
          <Action
            title="Stop Waiting for a Reply"
            icon={Icon.CheckCircle}
            onAction={() => perform("Marking done…", () => bloop.markDone(ids), onChange, undefined, false)}
          />
        )}
        <Action
          title="Move to Trash"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={leaves("Moving to Trash…", () => bloop.trash(ids))}
        />
      </ActionPanel.Section>

      {group && siblings.length > 1 && (
        <ActionPanel.Section title={group.title}>
          {unreadSiblings.length > 0 && (
            <Action
              title={`Mark ${unreadSiblings.length} ${day} as Read`}
              icon={Icon.CheckList}
              onAction={() => {
                const all = unreadSiblings.map((other) => other.id);
                return perform(
                  "Marking as read…",
                  () => bloop.mark("read", all),
                  onChange,
                  patched(all, { unread: false }),
                  { work: () => bloop.mark("unread", all), update: patched(all, { unread: true }) },
                );
              }}
            />
          )}
          {email.mailbox !== "archive" && (
            <Action
              title={`Archive All ${siblings.length} ${day}`}
              icon={Icon.Tray}
              onAction={async () => {
                const sure = await confirmAlert({
                  title: `Archive ${siblings.length} emails?`,
                  message: `The ${siblings.length} emails showing under ${group.title} go to the Archive. You can undo it straight after.`,
                  primaryAction: { title: "Archive All", style: Alert.ActionStyle.Destructive },
                });
                if (!sure) return;
                const all = siblings.map((other) => other.id);
                await perform("Archiving…", () => bloop.archive(all), onChange, without(all));
              }}
            />
          )}
        </ActionPanel.Section>
      )}

      <ActionPanel.Section>
        {email.has_attachments && (
          <Action
            title="Save Attachments to Downloads"
            icon={Icon.Download}
            shortcut={shortcut("s", "cmd", "opt")}
            onAction={() => perform("Saving…", () => bloop.saveAttachments(email.id), onChange, undefined, false)}
          />
        )}
        {(email.category === "newsletters" || email.category === "promotions") && (
          <UnsubscribeAction sender={sender.address} name={sender.name} onChange={onChange} />
        )}
        <Action.CopyToClipboard
          title="Copy Sender Address"
          content={sender.address}
          shortcut={shortcut("c", "cmd", "shift")}
        />
        <Action.CopyToClipboard title="Copy Subject" content={email.subject} shortcut={shortcut(".", "cmd")} />
        <Action
          title="Undo Last Change"
          icon={Icon.Undo}
          shortcut={shortcut("z", "cmd")}
          onAction={() => perform("Undoing…", bloop.undo, onChange, undefined, false)}
        />
      </ActionPanel.Section>

      {listActions && <ActionPanel.Section>{listActions}</ActionPanel.Section>}
    </ActionPanel>
  );
}

function SnoozeMenu({ ids, onChange, inDetail }: { ids: string[]; onChange: OnChange; inDetail?: boolean }) {
  const { pop } = useNavigation();
  const snooze = async (date: Date) => {
    const done = await perform("Snoozing…", () => bloop.snooze(date, ids), onChange, without(ids));
    if (done && inDetail) pop();
    return done;
  };
  return (
    <ActionPanel.Submenu title="Snooze…" icon={Icon.Clock} shortcut={shortcut("s", "cmd", "shift")}>
      {snoozeTimes().map(({ title, date }) => (
        <Action
          key={title}
          title={`${title} · ${shortWhen(date.toISOString())}`}
          icon={Icon.Clock}
          onAction={() => snooze(date)}
        />
      ))}
      <Action.Push title="Pick a Date…" icon={Icon.Calendar} target={<SnoozeForm onPick={snooze} />} />
    </ActionPanel.Submenu>
  );
}

function SnoozeForm({ onPick }: { onPick: (date: Date) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ until: Date | null }>({
    validation: {
      until: (value) => (!value || value.getTime() < Date.now() + 60_000 ? "Pick a time in the future" : undefined),
    },
    // Stays open, with the date picked, if the snooze doesn't go through.
    onSubmit: async ({ until }) => {
      if (until && (await onPick(until))) pop();
    },
  });
  return (
    <Form
      navigationTitle="Snooze Until"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Snooze" icon={Icon.Clock} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.DatePicker title="Bring It Back" {...itemProps.until} />
    </Form>
  );
}

function MoveMenu({ email, onChange, inDetail }: { email: Email; onChange: OnChange; inDetail?: boolean }) {
  const { pop } = useNavigation();
  const [opened, setOpened] = useState(false);
  const { data, isLoading } = useCachedPromise(bloop.listFolders, [email.account || undefined], { execute: opened });
  const folders = (data ?? [])
    .filter((group) => !email.account || group.account === email.account)
    .flatMap((group) => group.folders)
    .filter(
      (folder) =>
        folder.kind !== email.mailbox &&
        folder.name !== email.mailbox &&
        folder.kind !== "flagged" &&
        folder.kind !== "snoozed" &&
        folder.kind !== "all",
    );

  return (
    <ActionPanel.Submenu
      title="Move to…"
      icon={Icon.Folder}
      shortcut={shortcut("m", "cmd", "shift")}
      isLoading={isLoading}
      onOpen={() => setOpened(true)}
    >
      {folders.map((folder) => (
        <Action
          key={folder.name}
          title={folder.name}
          icon={folder.kind === "folder" ? Icon.Folder : Icon.Tray}
          onAction={async () => {
            const done = await perform(
              "Moving…",
              () => bloop.move(folder.name, [email.id]),
              onChange,
              without([email.id]),
            );
            if (done && inDetail) pop();
          }}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

function LabelMenu({ email, onChange }: { email: Email; onChange: OnChange }) {
  const [opened, setOpened] = useState(false);
  const { data, isLoading } = useCachedPromise(bloop.listLabels, [], { execute: opened });
  const has = (name: string) => email.labels.some((own) => own.toLowerCase() === name.toLowerCase());

  return (
    <ActionPanel.Submenu
      title="Label…"
      icon={Icon.Tag}
      shortcut={shortcut("b", "cmd", "shift")}
      isLoading={isLoading}
      onOpen={() => setOpened(true)}
    >
      {(data ?? []).map((name) => {
        const remove = has(name);
        return (
          <Action
            key={name}
            title={name}
            icon={remove ? Icon.CheckCircle : Icon.Circle}
            onAction={() =>
              perform(
                remove ? "Removing label…" : "Labeling…",
                () => bloop.label(name, [email.id], remove),
                onChange,
                patched([email.id], {
                  labels: remove
                    ? email.labels.filter((own) => own.toLowerCase() !== name.toLowerCase())
                    : [...email.labels, name],
                }),
                {
                  work: () => bloop.label(name, [email.id], !remove),
                  update: patched([email.id], { labels: email.labels }),
                },
              )
            }
          />
        );
      })}
    </ActionPanel.Submenu>
  );
}

function UnsubscribeAction({ sender, name, onChange }: { sender: string; name: string; onChange: OnChange }) {
  const ask = async (alsoArchive: boolean) => {
    const sure = await confirmAlert({
      title: `Unsubscribe from ${name}?`,
      message: alsoArchive ? "Their emails in your Inbox are archived too." : undefined,
      primaryAction: { title: "Unsubscribe", style: Alert.ActionStyle.Destructive },
    });
    if (sure) await perform("Unsubscribing…", () => bloop.unsubscribe(sender, alsoArchive), onChange, undefined, false);
  };
  return (
    <ActionPanel.Submenu title="Unsubscribe…" icon={Icon.BellDisabled}>
      <Action title="Unsubscribe" onAction={() => ask(false)} />
      <Action title="Unsubscribe and Archive Their Emails" onAction={() => ask(true)} />
    </ActionPanel.Submenu>
  );
}
