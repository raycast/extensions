// The result page for Brief Me and Check Selected Text: what Bevia reached near the words, and the disagreements the
// record already holds. Bevia does not judge whether any of it backs the words up, so this page never says it does.

import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { isUnpaired, problemMd, useReconnect } from "./gate";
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

async function load(p: Props, link: Linked): Promise<{ md: string; unpaired?: boolean }> {
  try {
    return { md: await found(p, link) };
  } catch (e) {
    return { md: problemMd(e), unpaired: isUnpaired(e) };
  }
}

async function found(p: Props, link: Linked): Promise<string> {
  const head = `# ${p.heading}\n\n${quoteMd(p.words)}`;
  const reply = foundReply(await tool(link, p.door.name, { [p.door.field]: p.words }));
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
  const { link, reconnect } = useReconnect(props.link);
  const { data, isLoading, revalidate } = usePromise(load, [props, link]);
  return (
    <Detail
      isLoading={isLoading}
      markdown={data?.md ?? ""}
      actions={
        <ActionPanel>
          {data?.unpaired ? <Action title="Connect Again" icon={Icon.Link} onAction={reconnect} /> : null}
          {data && !data.unpaired ? <Action.CopyToClipboard title="Copy Result" content={data.md} /> : null}
          <Action title="Look Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    />
  );
}
