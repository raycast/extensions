import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import templatesData from "./templates.json";
import { CreatorTemplate, renderCreatorCard, renderStandaloneHtml } from "./render";

const templates = templatesData as CreatorTemplate[];

const PACKS: { key: string; title: string; subtitle: string }[] = [
  { key: "A", title: "Pack A — Knowledge & Teaching", subtitle: "Lessons, SaaS explainers, tutorials" },
  { key: "B", title: "Pack B — Short-Video Hooks", subtitle: "Reels, Shorts, TikTok talking-head videos" },
  { key: "C", title: "Pack C — Stories & Data", subtitle: "Faceless, finance, tech, podcast channels" },
];

const PACK_COLORS: Record<string, Color> = {
  A: Color.Orange,
  B: Color.Green,
  C: Color.Blue,
};

function detailMarkdown(t: CreatorTemplate): string {
  const f = t.fields;
  const lines = [
    `# ${f.title}`,
    "",
    f.body,
    "",
    "---",
    "",
    `**Template:** ${t.name}  `,
    `**Pack:** ${t.pack} · ${t.category}  `,
    `**Type:** ${t.type} · **Animation:** ${t.animation}`,
    "",
    t.description,
  ];
  if (f.items?.length) {
    lines.push("", ...f.items.map((item) => `- ${item}`));
  }
  if (f.labels?.length && f.numbers?.length) {
    lines.push("", ...f.labels.map((label, i) => `- ${label}: ${f.numbers?.[i] ?? ""}${f.unit ?? ""}`));
  }
  lines.push(
    "",
    "Copy the standalone HTML and open it full-screen, or add it as an OBS browser source to record the animation.",
  );
  return lines.join("\n");
}

export default function Command() {
  return (
    <List isShowingDetail searchBarPlaceholder="Search 58 creator templates...">
      {PACKS.map((pack) => (
        <List.Section key={pack.key} title={pack.title} subtitle={pack.subtitle}>
          {templates
            .filter((t) => t.pack === pack.key)
            .map((t) => (
              <List.Item
                key={t.id}
                id={t.id}
                icon={{ source: Icon.Play, tintColor: PACK_COLORS[t.pack] }}
                title={t.name}
                subtitle={t.category}
                keywords={[t.pack, t.category, t.type, t.description, t.fields.title]}
                accessories={[{ tag: { value: `Pack ${t.pack}`, color: PACK_COLORS[t.pack] } }]}
                detail={<List.Item.Detail markdown={detailMarkdown(t)} />}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard title="Copy HTML" icon={Icon.Code} content={renderStandaloneHtml(t)} />
                    <Action.CopyToClipboard
                      title="Copy Creator Card"
                      icon={Icon.Document}
                      content={renderCreatorCard(t)}
                    />
                    <Action.OpenInBrowser
                      title="Open Gumroad Storefront"
                      icon={Icon.Globe}
                      url="https://danielverse87.gumroad.com"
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
