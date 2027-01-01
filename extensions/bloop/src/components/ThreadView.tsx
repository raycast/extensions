import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { asText, inline, longWhen, parseAddress } from "../lib/format";
import type { Email } from "../lib/types";
import { EmailActions, useLiveEmail, type OnChange } from "./EmailActions";

/** The whole conversation, oldest first, each email in its own words without the quoted ones. */
export function ThreadView({ email: opened, onChange }: { email: Email; onChange: OnChange }) {
  const [email, live] = useLiveEmail(opened, onChange);
  const { data, isLoading } = usePromise(bloop.readThread, [email.id]);

  const markdown = [
    `# ${inline(email.subject || "(No Subject)")}`,
    ...(data ?? []).map((one) => {
      const from = parseAddress(one.from);
      const text = asText(one.text ?? one.preview ?? "").trim() || "_No text._";
      return `**${inline(from.name)}** · ${longWhen(one.date)}\n\n${text}`;
    }),
  ].join("\n\n---\n\n");

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Conversation · ${data?.length ?? "…"} emails`}
      markdown={markdown}
      actions={<EmailActions email={email} onChange={live} inDetail />}
    />
  );
}
