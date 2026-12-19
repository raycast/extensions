import { Action, ActionPanel, Icon, List } from "@raycast/api";
import data from "./data/abbreviations.json";
import { abbrUrl } from "./site";

type Abbreviation = {
  slug: string;
  url?: string;
  abbr: string;
  standsFor: string;
  group: string;
  answer: string;
  use: string[];
  examples: string[];
  skip: string;
  instead: string[];
};

const ITEMS = data as Abbreviation[];
const GROUPS = [...new Set(ITEMS.map((a) => a.group))];

function detail(a: Abbreviation): string {
  const parts = [`# ${a.abbr}`, `**${a.standsFor}**`, a.answer];
  if (a.examples.length)
    parts.push("## Example", ...a.examples.slice(0, 2).map((e) => `> ${e.replace(/\n/g, "\n> ")}`));
  if (a.use.length) parts.push("## When to use it", ...a.use.map((u) => `- ${u}`));
  if (a.skip) parts.push("## When to skip it", a.skip);
  if (a.instead.length) parts.push("## Write instead", ...a.instead.map((i) => `- ${i}`));
  return parts.join("\n\n");
}

export default function Command() {
  return (
    <List isShowingDetail searchBarPlaceholder="Search abbreviations, e.g. EOD, PFA, OOO">
      {GROUPS.map((g) => (
        <List.Section key={g} title={g}>
          {ITEMS.filter((a) => a.group === g).map((a) => (
            <List.Item
              key={a.slug}
              title={a.abbr}
              subtitle={a.standsFor}
              keywords={[a.standsFor, ...a.standsFor.split(/\s+/)]}
              detail={<List.Item.Detail markdown={detail(a)} />}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Meaning" content={a.standsFor} />
                  <Action.Paste title="Paste Meaning" content={a.standsFor} />
                  {a.instead[0] && (
                    <Action.CopyToClipboard
                      title="Copy Plain English Alternative"
                      content={a.instead[0]}
                      icon={Icon.Text}
                    />
                  )}
                  <Action.OpenInBrowser
                    title="Open Full Guide"
                    url={a.url ?? abbrUrl(a.slug)}
                    shortcut={{ modifiers: ["cmd"], key: "o" }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
