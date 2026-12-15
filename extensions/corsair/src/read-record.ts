import { withAccessToken } from "@raycast/utils";

import { appName } from "./lib/apps";
import { openRecord } from "./lib/corsair";
import { fullDate } from "./lib/format";
import { corsairAuth } from "./lib/oauth";

type Input = {
  /** The `uri` of an item a mention search returned, like corsair://record/gmail%3Amessages%3A123. */
  uri: string;
};

const PREFIX = "corsair://record/";

// Raycast asks for a mentioned record when the message is sent and whenever the AI reads it again.
export default withAccessToken(corsairAuth)(async function readRecord(input: Input): Promise<string> {
  if (!input.uri.startsWith(PREFIX)) throw new Error(`Not a Corsair record: ${input.uri}`);
  const id = decodeURIComponent(input.uri.slice(PREFIX.length));
  const record = await openRecord(id);
  if (!record) return `Corsair couldn't find record ${id}. It may have been deleted.`;

  const fields = Object.entries(record.fields ?? {})
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `- ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
  const head = [
    `# ${record.title || "Untitled"}`,
    `${appName(record.app)} ${record.type ?? "record"}${fullDate(record.occurredAt) ? `, ${fullDate(record.occurredAt)}` : ""}`,
    record.url ? `Link: ${record.url}` : "",
    `Corsair record id: ${record.id}`,
  ].filter(Boolean);
  const more =
    record.pages && record.pages > 1
      ? `\n\n(Page 1 of ${record.pages}. Search Corsair with this id for the rest.)`
      : "";
  return `${head.join("\n")}\n\n${fields.join("\n")}\n\n${(record.text ?? "").trim()}${more}`;
});
