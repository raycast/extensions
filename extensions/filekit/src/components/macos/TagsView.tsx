import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { changeTags, recentTags } from "../../lib/actions/metadata-flows";
import { showFailure } from "../../lib/feedback";
import { readTags, STANDARD_TAGS } from "../../lib/macos/tags";
import type { Preferences } from "../../lib/prefs";
import { SpotlightView } from "./SpotlightView";

const TAG_COLORS: Record<string, Color> = {
  Red: Color.Red,
  Orange: Color.Orange,
  Yellow: Color.Yellow,
  Green: Color.Green,
  Blue: Color.Blue,
  Purple: Color.Purple,
  Gray: Color.SecondaryText,
};

function tagIcon(tag: string) {
  return { source: Icon.Tag, tintColor: TAG_COLORS[tag] ?? Color.PrimaryText };
}

/** Add, remove and find Finder tags. Every change can be undone. */
export function TagsView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const [search, setSearch] = useState("");
  const current = usePromise(readTags, [paths], { onError: () => undefined });
  const recent = usePromise(() => recentTags().read());
  const counts = new Map<string, number>();
  for (const tags of Object.values(current.data ?? {})) for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const onFiles = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const present = new Set(onFiles.map(([t]) => t.toLowerCase()));
  const suggestions = [...new Set([...(recent.data ?? []), ...STANDARD_TAGS])].filter(
    (t) => !present.has(t.toLowerCase()),
  );
  const typed = search.trim();
  const isNew = typed && ![...present, ...suggestions.map((s) => s.toLowerCase())].includes(typed.toLowerCase());

  const run = (p: Promise<void>) => p.then(() => current.revalidate()).catch(showFailure);
  const label = paths.length === 1 ? paths[0].split("/").pop() : `${paths.length} items`;

  return (
    <List
      isLoading={current.isLoading}
      navigationTitle={`Tags: ${label}`}
      searchBarPlaceholder="Type a tag to add or find…"
      onSearchTextChange={setSearch}
      filtering
    >
      {isNew && (
        <List.Section title="New Tag">
          <List.Item
            title={`Add “${typed}”`}
            icon={Icon.Plus}
            actions={
              <ActionPanel>
                <Action
                  title={`Add “${typed}”`}
                  icon={Icon.Plus}
                  onAction={() => run(changeTags(paths, { add: [typed] }, prefs))}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title={paths.length === 1 ? "On This Item" : "On These Items"}>
        {onFiles.map(([tag, n]) => (
          <List.Item
            key={`on-${tag}`}
            title={tag}
            icon={tagIcon(tag)}
            accessories={paths.length > 1 ? [{ text: `${n} of ${paths.length}` }] : []}
            actions={
              <ActionPanel>
                <Action
                  title={`Remove “${tag}”`}
                  icon={Icon.MinusCircle}
                  style={Action.Style.Destructive}
                  onAction={() => run(changeTags(paths, { remove: [tag] }, prefs))}
                />
                {paths.length > 1 && n < paths.length && (
                  <Action
                    title={`Add “${tag}” to All`}
                    icon={Icon.Plus}
                    onAction={() => run(changeTags(paths, { add: [tag] }, prefs))}
                  />
                )}
                <Action.Push
                  title={`Find Files Tagged “${tag}”`}
                  icon={Icon.MagnifyingGlass}
                  target={<SpotlightView initial={`tag:"${tag}"`} prefs={prefs} />}
                />
                <Action
                  title="Remove All Tags"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => run(changeTags(paths, { replace: [] }, prefs))}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Add">
        {suggestions.map((tag) => (
          <List.Item
            key={`add-${tag}`}
            title={tag}
            icon={tagIcon(tag)}
            actions={
              <ActionPanel>
                <Action
                  title={`Add “${tag}”`}
                  icon={Icon.Plus}
                  onAction={() => run(changeTags(paths, { add: [tag] }, prefs))}
                />
                <Action.Push
                  title={`Find Files Tagged “${tag}”`}
                  icon={Icon.MagnifyingGlass}
                  target={<SpotlightView initial={`tag:"${tag}"`} prefs={prefs} />}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
