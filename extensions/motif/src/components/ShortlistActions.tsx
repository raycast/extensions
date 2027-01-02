import { Action, ActionPanel, Alert, Color, Form, Icon, Keyboard, confirmAlert, useNavigation } from "@raycast/api";
import { useState } from "react";
import { shortlistLink } from "../lib/links";
import { openInApp, useMotifApp } from "../lib/motif-app";
import { agentName, pick, reject, remove, titleOf } from "../lib/shortlists";
import { withToast } from "../lib/toast";
import type { Shortlist, ShortlistItem } from "../lib/types";

/** Called with the shortlist as it is after the decision. */
type OnDecided = (shortlist: Shortlist) => void;

export function PickAction({
  shortlist,
  item,
  onDecided,
}: {
  shortlist: Shortlist;
  item: ShortlistItem;
  onDecided: OnDecided;
}) {
  return (
    <Action
      title={shortlist.status === "pending" ? "Pick This Option" : "Pick This Instead"}
      icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
      onAction={() => pickWithToast(shortlist, item, "", onDecided)}
    />
  );
}

export function PickWithNoteAction({
  shortlist,
  item,
  onDecided,
}: {
  shortlist: Shortlist;
  item: ShortlistItem;
  onDecided: OnDecided;
}) {
  return (
    <Action.Push
      title="Pick with Note…"
      icon={Icon.Pencil}
      target={
        <NoteForm
          title={`Pick ${item.name}`}
          placeholder="What to change about it"
          onSubmit={(note) => pickWithToast(shortlist, item, note, onDecided)}
        />
      }
    />
  );
}

export function RejectAction({ shortlist, onDecided }: { shortlist: Shortlist; onDecided: OnDecided }) {
  return (
    <Action.Push
      title="Reject All Options…"
      icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
      shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
      target={
        <NoteForm
          title="Reject All Options"
          placeholder="What you want instead"
          onSubmit={(note) => rejectWithToast(shortlist, note, onDecided)}
        />
      }
    />
  );
}

/** The actions on a shortlist as a whole, in every view that lists or shows one. */
export function ShortlistSection({ shortlist, onRefresh, onRemoved }: ShortlistSectionProps) {
  const inApp = useMotifApp();
  return (
    <ActionPanel.Section title={`Shortlist #${shortlist.id}`}>
      {inApp && (
        <Action
          title="Open Shortlist in Motif"
          icon={Icon.AppWindowList}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          onAction={() => openInApp(shortlistLink(shortlist.id))}
        />
      )}
      <Action.CopyToClipboard title="Copy Shortlist Number" content={`#${shortlist.id}`} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
      <Action
        title="Delete Shortlist"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={Keyboard.Shortcut.Common.Remove}
        onAction={() => removeAfterConfirming(shortlist, onRemoved)}
      />
    </ActionPanel.Section>
  );
}

interface ShortlistSectionProps {
  shortlist: Shortlist;
  onRefresh: () => void;
  onRemoved: () => void;
}

function NoteForm({
  title,
  placeholder,
  onSubmit,
}: {
  title: string;
  placeholder: string;
  onSubmit: (note: string) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const [submitting, setSubmitting] = useState(false);
  return (
    <Form
      isLoading={submitting}
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={title}
            onSubmit={async ({ note }: { note: string }) => {
              if (submitting) return;
              setSubmitting(true);
              const ok = await onSubmit(note.trim());
              setSubmitting(false);
              if (ok) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea id="note" title="Note for the Agent" placeholder={`${placeholder} (optional)`} autoFocus />
    </Form>
  );
}

function pickWithToast(shortlist: Shortlist, item: ShortlistItem, note: string, onDecided: OnDecided) {
  return withToast(`Picking ${item.name}`, "Could not pick", async () => {
    onDecided(await pick(shortlist, item, note));
    return { title: `Picked ${item.name}`, message: nextStep(shortlist) };
  });
}

function rejectWithToast(shortlist: Shortlist, note: string, onDecided: OnDecided) {
  return withToast(`Rejecting shortlist #${shortlist.id}`, "Could not reject", async () => {
    onDecided(await reject(shortlist, note));
    return { title: `Rejected shortlist #${shortlist.id}`, message: nextStep(shortlist) };
  });
}

/** The agent does not watch for a decision. It reads it when you tell it to go on. */
function nextStep(shortlist: Shortlist): string | undefined {
  const agent = agentName(shortlist);
  return agent ? `Tell ${agent} to continue with shortlist #${shortlist.id}` : undefined;
}

async function removeAfterConfirming(shortlist: Shortlist, onRemoved: () => void) {
  const confirmed = await confirmAlert({
    title: `Delete shortlist #${shortlist.id}?`,
    message: titleOf(shortlist),
    icon: { source: Icon.Trash, tintColor: Color.Red },
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  await withToast(`Deleting shortlist #${shortlist.id}`, "Could not delete", async () => {
    await remove(shortlist);
    onRemoved();
    return { title: `Deleted shortlist #${shortlist.id}` };
  });
}
