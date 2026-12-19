import { Color, getPreferenceValues, Icon, List } from "@raycast/api";
import { getAvatarIcon, type MutatePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { asText, byDay, inline, longWhen, parseAddress, shortWhen } from "../lib/format";
import type { Email } from "../lib/types";
import { EmailActions, type OnChange } from "./EmailActions";

/** A change that shows straight away, then reloads to be sure. */
export function changer(mutate: MutatePromise<Email[] | undefined>): OnChange {
  return async (change, update) => {
    await mutate(change, update ? { optimisticUpdate: (emails) => update(emails ?? []) } : undefined);
  };
}

/** Whose name leads each row: who sent it, or, for mail you sent, who it went to. */
export type Perspective = "from" | "to";

/** Whether an email has every word of a filter in who it's from or to, its subject, labels or preview. */
export function matches(email: Email, filter: string): boolean {
  const text = [email.from, ...email.to, email.subject, ...email.labels, email.preview].join(" ").toLowerCase();
  return filter
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

interface Props {
  emails: Email[];
  /**
   * What's typed in the search bar. The list filters itself, rather than leaving it to Raycast, so that
   * Archive All acts on exactly the emails showing.
   */
  filter?: string;
  perspective?: Perspective;
  onChange: OnChange;
  /** Actions about the whole list, at the bottom of every email's menu. */
  listActions?: ReactNode;
}

/** Emails grouped by day, newest first, each with the whole ⌘K menu. */
export function EmailSections({ emails, filter = "", perspective = "from", onChange, listActions }: Props) {
  const { showPreview } = getPreferenceValues<Preferences>();
  const showing = filter.trim() ? emails.filter((email) => matches(email, filter)) : emails;
  return byDay(showing).map((group) => (
    <List.Section key={group.title} title={group.title} subtitle={String(group.emails.length)}>
      {group.emails.map((email) => (
        <EmailItem
          key={email.id}
          email={email}
          perspective={perspective}
          showPreview={showPreview}
          actions={<EmailActions email={email} onChange={onChange} group={group} listActions={listActions} />}
        />
      ))}
    </List.Section>
  ));
}

function EmailItem({
  email,
  perspective,
  showPreview,
  actions,
}: {
  email: Email;
  perspective: Perspective;
  showPreview: boolean;
  actions: ReactNode;
}) {
  const from = parseAddress(email.from);
  const to = email.to.map((address) => parseAddress(address).name);
  const who = perspective === "to" ? `To: ${to.join(", ") || "—"}` : from.name;
  const subject = email.subject || "(No Subject)";

  // Beside the preview the list is narrow: just who and when, as the preview shows the rest.
  const accessories: List.Item.Accessory[] = [];
  if (email.flagged) accessories.push({ icon: { source: Icon.Flag, tintColor: Color.Orange }, tooltip: "Flagged" });
  if (!showPreview) {
    if (email.has_attachments) accessories.push({ icon: Icon.Paperclip, tooltip: "Has attachments" });
    for (const name of email.labels.slice(0, 2)) accessories.push({ tag: name });
    if (email.snoozed_until)
      accessories.push({ icon: Icon.Alarm, tooltip: `Snoozed until ${longWhen(email.snoozed_until)}` });
  }
  accessories.push({ text: shortWhen(email.date), tooltip: longWhen(email.date) });

  return (
    <List.Item
      id={email.id}
      icon={
        email.unread
          ? { source: Icon.CircleFilled, tintColor: Color.Blue, tooltip: "Unread" }
          : getAvatarIcon(perspective === "to" ? to[0] || "?" : from.name)
      }
      title={who}
      subtitle={showPreview ? undefined : subject}
      keywords={[from.address, ...email.to, subject, ...email.labels]}
      accessories={accessories}
      detail={
        showPreview && (
          <List.Item.Detail
            markdown={`## ${inline(subject)}\n\n${asText(email.preview)}`}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="From" text={email.from} />
                {perspective === "to" && <List.Item.Detail.Metadata.Label title="To" text={email.to.join(", ")} />}
                <List.Item.Detail.Metadata.Label title="Date" text={longWhen(email.date)} />
                <List.Item.Detail.Metadata.Label title="Account" text={email.account} />
                {email.has_attachments && (
                  <List.Item.Detail.Metadata.Label title="Attachments" icon={Icon.Paperclip} text="Yes" />
                )}
                {email.snoozed_until && (
                  <List.Item.Detail.Metadata.Label title="Snoozed Until" text={longWhen(email.snoozed_until)} />
                )}
                {email.labels.length > 0 && (
                  <List.Item.Detail.Metadata.TagList title="Labels">
                    {email.labels.map((name) => (
                      <List.Item.Detail.Metadata.TagList.Item key={name} text={name} />
                    ))}
                  </List.Item.Detail.Metadata.TagList>
                )}
              </List.Item.Detail.Metadata>
            }
          />
        )
      }
      actions={actions}
    />
  );
}
