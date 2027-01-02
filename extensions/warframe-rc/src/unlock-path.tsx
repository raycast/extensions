import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import type { UnlockKind, UnlockNode } from "./data/unlock-paths";
import { DETAIL_HERO_WIDTH, withRaycastImageSize } from "./lib/images";
import {
  filterUnlockNodes,
  listSearchableUnlockNodes,
  resolveUnlockPath,
  unlockDataVersionLabel,
  unlockKindLabel,
  unlockListAccessory,
  unlockPathPlainText,
  wikiUrlForUnlock,
} from "./lib/unlock-path";
import {
  countCompletedSteps,
  isUnlockStepComplete,
  progressLabel,
  useUnlockProgress,
  withStepsMarked,
  withToggledStep,
  type UnlockProgressMap,
} from "./lib/unlock-progress";
import { fetchWikiPageThumbnails, wikiThumbnailFor } from "./lib/wiki";

type KindFilter = UnlockKind | "all";

const KIND_FILTERS: { id: KindFilter; title: string }[] = [
  { id: "all", title: "All" },
  { id: "quest", title: "Quests" },
  { id: "warframe", title: "Warframes" },
  { id: "weapon", title: "Weapons" },
  { id: "item", title: "Items" },
  { id: "mode", title: "Modes" },
  { id: "area", title: "Areas" },
  { id: "system", title: "Systems" },
];

function kindIcon(kind: UnlockKind): Icon {
  switch (kind) {
    case "quest":
      return Icon.Book;
    case "mode":
      return Icon.Bolt;
    case "area":
      return Icon.Globe;
    case "system":
      return Icon.Gear;
    case "gate":
      return Icon.Lock;
    case "warframe":
      return Icon.Person;
    case "weapon":
      return Icon.Hammer;
    case "item":
      return Icon.Box;
  }
}

function stepDetailMarkdown(node: UnlockNode, destinationId: string, imageUrl?: string): string {
  const lines: string[] = [`# ${node.name}`, ""];
  if (imageUrl) {
    lines.push(`![${node.name}](${withRaycastImageSize(imageUrl, { width: DETAIL_HERO_WIDTH })})`, "");
  }
  lines.push(`**Type:** ${unlockKindLabel(node.kind)}`);
  if (typeof node.masteryRank === "number") {
    lines.push(`**Mastery Rank:** ${node.masteryRank}`);
  }
  if (node.id === destinationId) {
    lines.push("", "_This is the destination._");
  }
  if (node.summary) {
    lines.push("", node.summary);
  }
  if (node.notes?.length) {
    lines.push("", "**Notes**");
    for (const note of node.notes) {
      lines.push(`- ${note}`);
    }
  }
  return lines.join("\n");
}

function unlockStepImageUrl(
  node: UnlockNode,
  images: Record<string, string> | undefined,
  repeatedImageUrls?: Set<string>,
): string | undefined {
  // Gates/junctions (and any other shared wiki art) stay on kind icons.
  if (node.kind === "gate") {
    return undefined;
  }
  const url = wikiThumbnailFor(images, node.wikiSlug, node.name);
  if (!url || repeatedImageUrls?.has(url)) {
    return undefined;
  }
  return url;
}

function UnlockPathChecklist({
  node,
  progress: progressFromParent,
  setProgress,
}: {
  node: UnlockNode;
  progress: UnlockProgressMap;
  setProgress: (next: UnlockProgressMap) => Promise<void>;
}) {
  // Pushed views may not re-render with new parent props; keep a local mirror for instant UI.
  const [progress, setLocalProgress] = useState(progressFromParent);
  useEffect(() => {
    setLocalProgress(progressFromParent);
  }, [progressFromParent]);

  const path = useMemo(() => resolveUnlockPath(node.id), [node.id]);
  const stepIds = useMemo(() => path.map((step) => step.id), [path]);
  const wikiTitles = useMemo(
    () => [
      ...new Set(
        path
          .filter((step) => step.kind !== "gate")
          .flatMap((step) => [step.wikiSlug, step.name].filter((value): value is string => Boolean(value))),
      ),
    ],
    [path],
  );
  const { data: wikiImages, isLoading: isLoadingImages } = useCachedPromise(fetchWikiPageThumbnails, [wikiTitles], {
    keepPreviousData: true,
  });
  const repeatedImageUrls = useMemo(() => {
    const counts = new Map<string, number>();
    for (const step of path) {
      if (step.kind === "gate") {
        continue;
      }
      const url = wikiThumbnailFor(wikiImages, step.wikiSlug, step.name);
      if (!url) {
        continue;
      }
      counts.set(url, (counts.get(url) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([url]) => url));
  }, [path, wikiImages]);
  const done = countCompletedSteps(progress, stepIds);
  const total = path.length;
  const wikiUrl = wikiUrlForUnlock(node);
  const plainPath = unlockPathPlainText(path);

  async function commitProgress(next: UnlockProgressMap) {
    await setProgress(next);
    setLocalProgress(next);
  }

  async function toggleStep(id: string) {
    await commitProgress(withToggledStep(progress, id));
  }

  async function markPath(completed: boolean) {
    await commitProgress(withStepsMarked(progress, stepIds, completed));
  }

  return (
    <List
      isLoading={isLoadingImages}
      isShowingDetail
      navigationTitle={node.name}
      searchBarPlaceholder="Filter path steps…"
    >
      <List.Section title="Checklist" subtitle={`${progressLabel(done, total)} complete`}>
        {path.map((step, index) => {
          const complete = isUnlockStepComplete(progress, step.id);
          const stepWiki = wikiUrlForUnlock(step);
          const imageUrl = unlockStepImageUrl(step, wikiImages, repeatedImageUrls);
          const accessories: List.Item.Accessory[] = [];
          if (complete) {
            accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Completed" });
          }
          if (step.id === node.id) {
            accessories.push({ tag: { value: "Goal", color: Color.Blue } });
          } else if (typeof step.masteryRank === "number") {
            accessories.push({ tag: { value: `MR ${step.masteryRank}` } });
          }

          return (
            <List.Item
              key={step.id}
              id={step.id}
              title={`${index + 1}. ${step.name}`}
              subtitle={unlockKindLabel(step.kind)}
              icon={imageUrl ?? kindIcon(step.kind)}
              accessories={accessories}
              detail={
                <List.Item.Detail
                  markdown={stepDetailMarkdown(step, node.id, imageUrl)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      {imageUrl ? (
                        <List.Item.Detail.Metadata.Label title="Image" icon={{ source: imageUrl }} text={step.name} />
                      ) : null}
                      <List.Item.Detail.Metadata.Label title="Status" text={complete ? "Completed" : "Not done"} />
                      <List.Item.Detail.Metadata.Label title="Type" text={unlockKindLabel(step.kind)} />
                      {typeof step.masteryRank === "number" ? (
                        <List.Item.Detail.Metadata.Label title="Mastery Rank" text={`MR ${step.masteryRank}`} />
                      ) : null}
                      <List.Item.Detail.Metadata.Label title="Path progress" text={progressLabel(done, total)} />
                      {stepWiki ? <List.Item.Detail.Metadata.Separator /> : null}
                      {stepWiki ? (
                        <List.Item.Detail.Metadata.Link title="Wiki" target={stepWiki} text="Open on Wiki" />
                      ) : null}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action
                    title={complete ? "Mark Incomplete" : "Mark Complete"}
                    icon={complete ? Icon.Circle : Icon.CheckCircle}
                    onAction={() => toggleStep(step.id)}
                  />
                  {stepWiki ? <Action.OpenInBrowser title="Open Wiki" url={stepWiki} /> : null}
                  <ActionPanel.Section title="Path">
                    <Action title="Mark Entire Path Complete" icon={Icon.Checkmark} onAction={() => markPath(true)} />
                    <Action
                      title="Clear Path Progress"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={async () => {
                        if (
                          await confirmAlert({
                            title: "Clear Path Progress?",
                            message:
                              "This removes completion for every step in this path, including steps shared with other destinations. This cannot be undone.",
                            primaryAction: {
                              title: "Clear Path Progress",
                              style: Alert.ActionStyle.Destructive,
                            },
                          })
                        ) {
                          await markPath(false);
                        }
                      }}
                    />
                    {wikiUrl ? <Action.OpenInBrowser title="Open Destination Wiki" url={wikiUrl} /> : null}
                    <Action.CopyToClipboard title="Copy Path" content={plainPath} />
                    <Action.CopyToClipboard title="Copy Name" content={node.name} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

export default function Command() {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const { progress, setProgress, clearProgress, isLoading } = useUnlockProgress();

  const nodes = useMemo(() => filterUnlockNodes(listSearchableUnlockNodes(), { query, kind }), [query, kind]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search quests, warframes, weapons, items…"
      onSearchTextChange={setQuery}
      filtering={false}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by type" value={kind} onChange={(value) => setKind(value as KindFilter)}>
          {KIND_FILTERS.map((filter) => (
            <List.Dropdown.Item key={filter.id} title={filter.title} value={filter.id} />
          ))}
        </List.Dropdown>
      }
    >
      {nodes.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matches"
          description="Try another name, alias, or clear the type filter."
        />
      ) : (
        <List.Section title="Destinations" subtitle={`${nodes.length} · ${unlockDataVersionLabel()}`}>
          {nodes.map((destination) => {
            const wikiUrl = wikiUrlForUnlock(destination);
            const path = resolveUnlockPath(destination.id);
            const done = countCompletedSteps(
              progress,
              path.map((step) => step.id),
            );
            const complete = path.length > 0 && done === path.length;

            return (
              <List.Item
                key={destination.id}
                id={destination.id}
                title={destination.name}
                subtitle={destination.summary}
                icon={complete ? { source: Icon.CheckCircle, tintColor: Color.Green } : kindIcon(destination.kind)}
                accessories={[
                  {
                    text: progressLabel(done, path.length),
                    tooltip: `${done} of ${path.length} steps complete`,
                  },
                  { text: unlockListAccessory(destination) },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Show Checklist"
                      target={<UnlockPathChecklist node={destination} progress={progress} setProgress={setProgress} />}
                      icon={Icon.CheckList}
                    />
                    {wikiUrl ? <Action.OpenInBrowser title="Open Wiki" url={wikiUrl} /> : null}
                    <Action.CopyToClipboard title="Copy Name" content={destination.name} />
                    <Action
                      title="Clear All Saved Progress"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={async () => {
                        if (
                          await confirmAlert({
                            title: "Clear All Saved Progress?",
                            message: "This removes completion progress for every unlock path. This cannot be undone.",
                            primaryAction: {
                              title: "Clear All Progress",
                              style: Alert.ActionStyle.Destructive,
                            },
                          })
                        ) {
                          await clearProgress();
                        }
                      }}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
