import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { markUsed } from "./lib/busy";
import { Database, Person, buildPeople, loadDatabase, normalizeName, updateDatabase } from "./lib/store";

export default function ManageDuplicates() {
  useEffect(markUsed, []);
  const { data: db, isLoading, mutate } = usePromise(loadDatabase);
  const people = useMemo(() => (db ? buildPeople(db) : []), [db]);

  const isMerged = (p: Person) => p.memberships.some((m) => db?.overrides.canonicalMappings[`${m.office}:${m.name}`]);
  const conflicts = people.filter((p) => p.hasNameConflict);
  const merged = people.filter((p) => isMerged(p) && !p.hasNameConflict);
  const matched = people.filter((p) => p.duplicateGroupId && !isMerged(p));
  const ignored = db?.overrides.ignoreNormalizedNames ?? [];

  async function change(run: (d: Database) => void, title: string) {
    await mutate(updateDatabase(run), { shouldRevalidateAfter: false });
    await showToast({ style: Toast.Style.Success, title });
  }

  const offices = (p: Person) => p.memberships.map((m) => ({ tag: `${m.office} ${m.userId}` }));

  const undoMerge = (p: Person) => (
    <Action
      title="Undo Merge"
      icon={Icon.Undo}
      onAction={() =>
        change((d) => {
          for (const m of p.memberships) delete d.overrides.canonicalMappings[`${m.office}:${m.name}`];
          delete d.overrides.displayNames[p.id];
        }, `Split ${p.displayName}`)
      }
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search duplicates and merges…">
      <List.EmptyView
        icon={Icon.CheckCircle}
        title="No duplicates"
        description="Nobody shares a name across offices."
      />
      <List.Section title="Merged Under Different Names" subtitle={String(conflicts.length)}>
        {conflicts.map((p) => (
          <List.Item
            key={p.id}
            title={p.displayName}
            subtitle={p.sourceNames.join(" / ")}
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            accessories={offices(p)}
            actions={
              <ActionPanel>
                <ActionPanel.Submenu title="Show as…" icon={Icon.Text}>
                  {p.sourceNames.map((name) => (
                    <Action
                      key={name}
                      title={name}
                      onAction={() => change((d) => (d.overrides.displayNames[p.id] = name), `Shown as ${name}`)}
                    />
                  ))}
                </ActionPanel.Submenu>
                {undoMerge(p)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Matched by Name" subtitle={String(matched.length)}>
        {matched.map((p) => (
          <List.Item
            key={p.id}
            title={p.displayName}
            icon={Icon.TwoPeople}
            accessories={offices(p)}
            actions={
              <ActionPanel>
                <Action
                  title="Not the Same Person"
                  icon={Icon.PersonLines}
                  onAction={() =>
                    change((d) => {
                      const key = normalizeName(p.displayName);
                      if (!d.overrides.ignoreNormalizedNames.includes(key)) d.overrides.ignoreNormalizedNames.push(key);
                    }, `Split ${p.displayName}`)
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Merged by Hand" subtitle={String(merged.length)}>
        {merged.map((p) => (
          <List.Item
            key={p.id}
            title={p.displayName}
            icon={Icon.Link}
            accessories={offices(p)}
            actions={<ActionPanel>{undoMerge(p)}</ActionPanel>}
          />
        ))}
      </List.Section>
      <List.Section title="Kept Apart" subtitle={String(ignored.length)}>
        {ignored.map((key) => (
          <List.Item
            key={key}
            title={key}
            icon={Icon.PersonLines}
            actions={
              <ActionPanel>
                <Action
                  title="Match by Name Again"
                  icon={Icon.Link}
                  onAction={() =>
                    change((d) => {
                      d.overrides.ignoreNormalizedNames = d.overrides.ignoreNormalizedNames.filter((k) => k !== key);
                    }, `Matching ${key} again`)
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
