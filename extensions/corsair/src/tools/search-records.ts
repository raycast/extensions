import { Icon } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";

import { appName } from "../lib/apps";
import { search, type SearchHit } from "../lib/corsair";
import { personName, relativeTime } from "../lib/format";
import { corsairAuth } from "../lib/oauth";

type Input = {
  /** What the user typed after choosing the search, empty for the newest records. */
  query: string;
};

type Item = {
  title: string;
  uri?: string;
  description?: string;
  icon?: string;
};

// Mention search icons are built-in icons, not image URLs, so the kind of record picks one.
function kindIcon(hit: SearchHit): string {
  const app = hit.pointer.plugin;
  const kind = `${hit.pointer.entityType} ${hit.what ?? ""}`.toLowerCase();
  if (app === "gmail" || kind.includes("email")) return Icon.Envelope;
  if (kind.includes("message") || kind.includes("chat")) return Icon.Message;
  if (kind.includes("event") || app === "googlecalendar") return Icon.Calendar;
  if (kind.includes("pull")) return Icon.Code;
  if (kind.includes("issue")) return Icon.Circle;
  if (kind.includes("file") || kind.includes("doc") || kind.includes("page")) return Icon.Document;
  if (kind.includes("person") || kind.includes("contact") || kind.includes("user")) return Icon.Person;
  return Icon.Dot;
}

export default withAccessToken(corsairAuth)(async function searchRecords(input: Input): Promise<Item[]> {
  const reply = await search({ query: input.query ?? "", limit: 15 });
  return (reply.hits ?? [])
    .filter((hit) => hit.open?.id)
    .map((hit) => {
      const who = personName(hit.thread?.latest?.who ?? hit.who?.from);
      const when = relativeTime(hit.thread?.latest?.at ?? hit.when?.at ?? hit.occurredAt);
      return {
        title: hit.title || "Untitled",
        uri: `corsair://record/${encodeURIComponent(hit.open!.id)}`,
        description: [appName(hit.pointer.plugin), who, when].filter(Boolean).join(" · "),
        icon: kindIcon(hit),
      };
    });
});
