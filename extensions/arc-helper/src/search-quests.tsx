import { ActionPanel, Action, List, Detail, Icon, Color } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  API,
  MetaForgeUrl,
  Quest,
  QuestItem,
  fetchAllPages,
  questCosmeticRewards,
  questCurrencyRewards,
  questInOneRound,
  questOptionalObjectives,
  questXp,
  resolveItemRef,
} from "./api";
import { formatNumber, itemTable, section } from "./format";
import { ViewItemsSubmenu } from "./item-detail";
import { getMapName } from "./maps";
import { GuideActions, RefreshAction, loadFailure } from "./ui";

const UNASSIGNED = "Other";

function questItemRef(entry: QuestItem) {
  return resolveItemRef(entry.item, entry.item_id);
}

function questItemTable(items: QuestItem[]): string {
  return itemTable(items.map((entry) => ({ item: questItemRef(entry), quantity: entry.quantity })));
}

/** Items that exist in MetaForge's database, for the "View Item" submenu. */
function questItems(quest: Quest) {
  return [...quest.rewards, ...quest.required_items, ...quest.granted_items]
    .map((entry) => entry.item)
    .filter((item): item is NonNullable<typeof item> => !!item?.id);
}

/** Quests that must be completed first, resolved against the loaded list when possible. */
function prerequisitesOf(quest: Quest, byId: Map<string, Quest>) {
  return (quest.manifest?.prerequisites ?? []).map((entry) => ({
    id: entry.quest_id,
    name: byId.get(entry.quest_id)?.name ?? entry.name,
    quest: byId.get(entry.quest_id),
  }));
}

/** Quests that list this quest as a prerequisite. */
function unlockedBy(quest: Quest, all: Quest[]): Quest[] {
  return all.filter((other) => other.manifest?.prerequisites?.some((entry) => entry.quest_id === quest.id));
}

function currencyText(quest: Quest): string[] {
  return questCurrencyRewards(quest).map((reward) => `${formatNumber(reward.quantity)} ${reward.name}`);
}

function cosmeticText(quest: Quest): string[] {
  return questCosmeticRewards(quest).map(
    (reward) => [reward.group, reward.setting].filter(Boolean).join(" ") + `: ${reward.name}`,
  );
}

function QuestActions({ quest, all }: { quest: Quest; all: Quest[] }) {
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  const related = [
    ...prerequisitesOf(quest, byId)
      .filter((entry) => entry.quest)
      .map((entry) => ({ quest: entry.quest as Quest, label: "Requires" })),
    ...unlockedBy(quest, all).map((entry) => ({ quest: entry, label: "Unlocks" })),
  ];
  return (
    <>
      <Action.OpenInBrowser url={MetaForgeUrl.quest(quest.id)} />
      <GuideActions links={quest.guide_links} url={quest.guide_url} />
      <ViewItemsSubmenu items={questItems(quest)} />
      {related.length > 0 && (
        <ActionPanel.Submenu
          title="View Related Quest"
          icon={Icon.List}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "u" }, Windows: { modifiers: ["ctrl"], key: "u" } }}
        >
          {related.map((entry) => (
            <Action.Push
              key={`${entry.label}-${entry.quest.id}`}
              title={`${entry.label}: ${entry.quest.name}`}
              target={<QuestDetail quest={entry.quest} all={all} />}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      <Action.CopyToClipboard title="Copy Quest Name" content={quest.name} />
    </>
  );
}

function QuestDetail({ quest, all }: { quest: Quest; all: Quest[] }) {
  const maps = [...new Set(quest.locations.map((location) => getMapName(location.map)))];
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  const prerequisites = prerequisitesOf(quest, byId);
  const unlocks = unlockedBy(quest, all);
  const optional = questOptionalObjectives(quest);
  const xp = questXp(quest);
  const currencies = currencyText(quest);
  const cosmetics = cosmeticText(quest);
  const inOneRound = questInOneRound(quest);

  const objectives = [
    inOneRound ? "_Some objectives must be completed in a single round._\n" : "",
    quest.objectives.map((objective) => `- ${objective}${optional.has(objective) ? " _(optional)_" : ""}`).join("\n"),
  ].join("\n");

  const otherRewards = [
    ...(xp > 0 ? [`${formatNumber(xp)} XP`] : []),
    ...currencies,
    ...cosmetics.map((text) => `Cosmetic — ${text}`),
  ];

  const markdown = [
    `# ${quest.name}`,
    quest.image ? `![${quest.name}](${quest.image})` : "",
    quest.description ? quest.description.replace(/^/gm, "> ") : "",
    section("Objectives", objectives),
    section("Required Items", questItemTable(quest.required_items)),
    section("Provided Items", questItemTable(quest.granted_items)),
    section(
      "Rewards",
      [questItemTable(quest.rewards), otherRewards.map((text) => `- ${text}`).join("\n")].filter(Boolean).join("\n\n"),
    ),
    section("Requires", prerequisites.map((entry) => `- ${entry.name}`).join("\n")),
    section("Unlocks", unlocks.map((entry) => `- ${entry.name}`).join("\n")),
    section("Locations", maps.map((map) => `- ${map}`).join("\n")),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={quest.name}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          {quest.trader_name && <Detail.Metadata.Label title="Trader" text={quest.trader_name} icon={Icon.Person} />}
          <Detail.Metadata.Label title="Objectives" text={String(quest.objectives.length)} />
          {xp > 0 && <Detail.Metadata.Label title="XP" text={formatNumber(xp)} icon={Icon.Star} />}
          {currencies.map((text) => (
            <Detail.Metadata.Label key={text} title="Reward" text={text} icon={Icon.Coins} />
          ))}
          <Detail.Metadata.Label title="Rewards" text={`${quest.rewards.length} item(s)`} icon={Icon.Gift} />
          {quest.required_items.length > 0 && (
            <Detail.Metadata.Label title="Required Items" text={`${quest.required_items.length} item(s)`} />
          )}
          {inOneRound && (
            <Detail.Metadata.TagList title="Rules">
              <Detail.Metadata.TagList.Item text="In one round" color={Color.Orange} />
            </Detail.Metadata.TagList>
          )}
          {prerequisites.length > 0 && (
            <Detail.Metadata.TagList title="Requires">
              {prerequisites.map((entry) => (
                <Detail.Metadata.TagList.Item key={entry.id} text={entry.name} />
              ))}
            </Detail.Metadata.TagList>
          )}
          {maps.length > 0 && (
            <Detail.Metadata.TagList title="Maps">
              {maps.map((map) => (
                <Detail.Metadata.TagList.Item key={map} text={map} />
              ))}
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="MetaForge" target={MetaForgeUrl.quest(quest.id)} text="View on MetaForge" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <QuestActions quest={quest} all={all} />
        </ActionPanel>
      }
    />
  );
}

function matches(quest: Quest, search: string): boolean {
  if (!search) return true;
  const needle = search.toLowerCase();
  return (
    quest.name.toLowerCase().includes(needle) ||
    (quest.description ?? "").toLowerCase().includes(needle) ||
    quest.objectives.some((objective) => objective.toLowerCase().includes(needle)) ||
    (quest.additional_rewards ?? []).some((reward) =>
      [reward.name, reward.group].some((text) => text?.toLowerCase().includes(needle)),
    ) ||
    [...quest.rewards, ...quest.required_items].some((entry) => questItemRef(entry).name.toLowerCase().includes(needle))
  );
}

export default function SearchQuests() {
  const [searchText, setSearchText] = useState("");
  const [trader, setTrader] = useState("all");

  const { isLoading, data, revalidate } = useCachedPromise(fetchAllPages<Quest>, [API.quests], {
    initialData: [],
    keepPreviousData: true,
    failureToastOptions: loadFailure("quests"),
  });

  const traders = useMemo(
    () => [...new Set(data.map((quest) => quest.trader_name ?? UNASSIGNED))].sort((a, b) => a.localeCompare(b)),
    [data],
  );

  const sections = useMemo(() => {
    const filtered = data.filter(
      (quest) => (trader === "all" || (quest.trader_name ?? UNASSIGNED) === trader) && matches(quest, searchText),
    );
    return traders
      .map((name) => ({ name, quests: filtered.filter((quest) => (quest.trader_name ?? UNASSIGNED) === name) }))
      .filter((group) => group.quests.length > 0);
  }, [data, traders, trader, searchText]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search quests, objectives or rewards..."
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Trader" value={trader} onChange={setTrader}>
          <List.Dropdown.Item title="All Traders" value="all" />
          <List.Dropdown.Section title="Traders">
            {traders.map((name) => (
              <List.Dropdown.Item key={name} title={name} value={name} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {sections.map((group) => (
        <List.Section key={group.name} title={group.name} subtitle={`${group.quests.length}`}>
          {group.quests.map((quest) => (
            <List.Item
              key={quest.id}
              icon={quest.image ? { source: quest.image, fallback: Icon.CheckCircle } : Icon.CheckCircle}
              title={quest.name}
              subtitle={`${quest.objectives.length} objective(s)`}
              accessories={[
                ...(quest.required_items.length > 0
                  ? [{ icon: Icon.Box, text: `${quest.required_items.length}`, tooltip: "Required items" }]
                  : []),
                { icon: Icon.Gift, text: `${quest.rewards.length}`, tooltip: "Rewards" },
                ...(questInOneRound(quest)
                  ? [{ icon: Icon.Repeat, tooltip: "Some objectives must be done in one round" }]
                  : []),
                ...(questXp(quest) > 0 ? [{ icon: Icon.Star, text: `${formatNumber(questXp(quest))} XP` }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action.Push title="View Details" icon={Icon.Eye} target={<QuestDetail quest={quest} all={data} />} />
                  <QuestActions quest={quest} all={data} />
                  <RefreshAction onRefresh={revalidate} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
