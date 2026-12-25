import { Action, ActionPanel, Icon, List } from "@raycast/api";
import data from "./data/phrases.json";
import { phraseUrl } from "./site";

type Rewrite = { text: string; to: string; where: string; note: string };
type Phrase = {
  slug: string;
  url?: string;
  question: string;
  blunt: string;
  group: string;
  answer: string;
  rewrites: Rewrite[];
  avoid: { text: string; why: string }[];
};

const PAGES = data as Phrase[];
const GROUPS = [...new Set(PAGES.map((p) => p.group))];

function Rewrites({ page }: { page: Phrase }) {
  return (
    <List
      isShowingDetail
      navigationTitle={page.question}
      searchBarPlaceholder="Filter by wording, recipient or channel"
    >
      <List.Section title={page.question} subtitle={`${page.rewrites.length} ways to say it`}>
        {page.rewrites.map((r, i) => (
          <List.Item
            key={i}
            title={r.text}
            accessories={[{ tag: r.to }, { text: r.where }]}
            keywords={[r.to, r.where]}
            detail={
              <List.Item.Detail
                markdown={`> ${r.text}\n\n**To:** ${r.to} · **Where:** ${r.where}\n\n${r.note}${
                  page.avoid.length
                    ? `\n\n## Avoid\n\n${page.avoid.map((a) => `- "${a.text}": ${a.why}`).join("\n")}`
                    : ""
                }`}
              />
            }
            actions={
              <ActionPanel>
                <Action.Paste title="Paste Phrase" content={r.text} />
                <Action.CopyToClipboard title="Copy Phrase" content={r.text} />
                <Action.OpenInBrowser
                  title="Open Full Guide"
                  url={page.url ?? phraseUrl(page.slug)}
                  shortcut={{ modifiers: ["cmd"], key: "o" }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default function Command() {
  return (
    <List searchBarPlaceholder="What do you need to say? e.g. say no, ask for an update">
      {GROUPS.map((g) => (
        <List.Section key={g} title={g}>
          {PAGES.filter((p) => p.group === g).map((p) => (
            <List.Item
              key={p.slug}
              title={p.question}
              subtitle={`instead of "${p.blunt}"`}
              accessories={[{ text: `${p.rewrites.length}`, icon: Icon.SpeechBubble }]}
              keywords={[p.blunt, ...p.slug.split("-")]}
              actions={
                <ActionPanel>
                  <Action.Push title="Show Phrases" icon={Icon.List} target={<Rewrites page={p} />} />
                  {p.rewrites[0] && <Action.Paste title="Paste First Phrase" content={p.rewrites[0].text} />}
                  <Action.OpenInBrowser
                    title="Open Full Guide"
                    url={p.url ?? phraseUrl(p.slug)}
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
