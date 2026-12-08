// The result page for Brief Me and Check Selected Text: what Bevia reached near the words, and the disagreements the
// record already holds. Bevia does not judge whether any of it backs the words up, so this page never says it does.

import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { problemMd } from "./gate";
import { tool, type Linked } from "./link";
import { foundReply, groupsMd, listMd, quoteMd } from "./replies";

interface Props {
  link: Linked;
  /** Which of Bevia's doors to use, and the name of the field the words go in. */
  door: { name: "bevia_brief"; field: "prompt" } | { name: "bevia_check"; field: "claim" };
  words: string;
  heading: string;
  nearTitle: string;
  nearNote: string;
  nothing: string;
}

async function load(p: Props): Promise<string> {
  const head = `# ${p.heading}\n\n${quoteMd(p.words)}`;
  let reply;
  try {
    reply = foundReply(await tool(p.link, p.door.name, { [p.door.field]: p.words }));
  } catch (e) {
    return problemMd(e);
  }
  if (reply.kind === "unavailable") return `${head}\n\n${reply.reason}`;
  const parts = [head];
  if (reply.near.length > 0) parts.push(`## ${p.nearTitle}\n\n*${p.nearNote}*\n\n${listMd(reply.near)}`);
  else parts.push(p.nothing);
  if (reply.disagreements.length > 0) {
    parts.push(`## Disagreements your World already holds\n\n${groupsMd(reply.disagreements)}`);
  }
  return parts.join("\n\n");
}

export function Found(props: Props) {
  const { data, isLoading, revalidate } = usePromise(load, [props]);
  return (
    <Detail
      isLoading={isLoading}
      markdown={data ?? ""}
      actions={
        <ActionPanel>
          {data ? <Action.CopyToClipboard title="Copy Result" content={data} /> : null}
          <Action title="Look Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    />
  );
}
