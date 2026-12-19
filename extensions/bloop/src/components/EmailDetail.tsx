import { Color, Detail, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import * as bloop from "../lib/bloop";
import { asText, inline, longWhen, parseAddress } from "../lib/format";
import type { Email } from "../lib/types";
import { EmailActions, useLiveEmail, type OnChange } from "./EmailActions";

/** One email in full, with every action. Opening it marks it read, as a mail app does. */
export function EmailDetail({ email: opened, onChange }: { email: Email; onChange: OnChange }) {
  const { markReadOnOpen } = getPreferenceValues<Preferences>();
  const [email, live] = useLiveEmail(opened, onChange);
  const { data: full, isLoading } = usePromise(bloop.readEmail, [email.id]);

  useEffect(() => {
    if (markReadOnOpen && opened.unread) {
      const read = (emails: Email[]) =>
        emails.map((other) => (other.id === opened.id ? { ...other, unread: false } : other));
      live(bloop.mark("read", [opened.id]), read).catch(() => undefined);
    }
  }, [opened.id]);

  const from = parseAddress(email.from);
  const subject = email.subject || "(No Subject)";
  const body = full ? asText(full.text) || "_This email has no text._" : asText(email.preview);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={subject}
      markdown={`# ${inline(subject)}\n\n${body}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="From" text={from.name} />
          {from.name !== from.address && <Detail.Metadata.Label title="" text={from.address} />}
          <Detail.Metadata.Label title="To" text={email.to.map((to) => parseAddress(to).name).join(", ") || "—"} />
          {full && full.cc.length > 0 && (
            <Detail.Metadata.Label title="Cc" text={full.cc.map((cc) => parseAddress(cc).name).join(", ")} />
          )}
          <Detail.Metadata.Label title="Date" text={longWhen(email.date)} />
          {email.snoozed_until && <Detail.Metadata.Label title="Snoozed Until" text={longWhen(email.snoozed_until)} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Account" text={email.account} />
          <Detail.Metadata.Label title="Mailbox" text={email.mailbox} />
          {(email.flagged || email.labels.length > 0) && (
            <Detail.Metadata.TagList title="Labels">
              {email.flagged && <Detail.Metadata.TagList.Item text="Flagged" color={Color.Orange} />}
              {email.labels.map((name) => (
                <Detail.Metadata.TagList.Item key={name} text={name} />
              ))}
            </Detail.Metadata.TagList>
          )}
          {full && full.attachments.length > 0 && (
            <Detail.Metadata.Label title="Attachments" text={full.attachments.join("\n")} />
          )}
        </Detail.Metadata>
      }
      actions={<EmailActions email={email} onChange={live} inDetail />}
    />
  );
}
