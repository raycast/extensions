import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showInFinder } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { access, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { runWithToast, withToast } from "./lib/actions";
import { listTarget, opt } from "./lib/argv";
import { listIcon, pluralize, smartListIcon } from "./lib/format";
import { privateFeaturesEnabled, remctl, runRemctl } from "./lib/remctl";
import { mutate, useSnapshot } from "./lib/store";
import type { ReminderList, Section, SmartList, Snapshot } from "./lib/types";
import { ListForm, NameForm, SmartListForm } from "./components/ListForms";
import { ReminderForm } from "./components/ReminderForm";
import { RemindersView, type ViewId } from "./components/RemindersView";
import { FailureEmptyView, useFailureToast } from "./components/LoadFailure";
import { useBadges } from "./components/useBadges";
import { withRemctl } from "./components/SetupScreen";

/** Built-in smart lists map to RemCTL's own views. */
const BUILT_IN_VIEWS: Record<string, ViewId> = {
  "com.apple.reminders.smartlist.today": "today",
  "com.apple.reminders.smartlist.flagged": "flagged",
  "com.apple.reminders.smartlist.all": "all",
  "com.apple.reminders.smartlist.completed": "completed",
  "com.apple.reminders.smartlist.urgent": "urgent",
  "com.apple.reminders.smartlist.scheduled": "upcoming",
};

function Command() {
  const { snapshot, isLoading, revalidate, error } = useSnapshot();
  useBadges(snapshot?.lists);
  useFailureToast(error, !!snapshot, "Couldn't refresh your lists");
  const lists = snapshot?.lists ?? [];
  const smartLists = snapshot?.smartLists ?? [];
  const topLevel = lists.filter((list) => !list.isGroup && list.parentListId === undefined && !list.group);
  const groups = lists.filter((list) => list.isGroup);

  // Reminders' sidebar order. Scheduled has no database row, so it is added here.
  const builtIns = ["today", "upcoming", "all", "flagged", "urgent", "completed"].flatMap((view) => {
    const smart = smartLists.find((item) => BUILT_IN_VIEWS[item.smartListType ?? ""] === view);
    if (smart) return [smart];
    if (view !== "upcoming") return [];
    const scheduled: SmartList = {
      id: -1,
      objectUUID: "",
      name: "Scheduled",
      kind: "built-in",
      smartListType: "com.apple.reminders.smartlist.scheduled",
      pinned: false,
    };
    return [scheduled];
  });
  const rows = [...builtIns, ...smartLists.filter((smart) => smart.kind === "custom")];
  const counts = snapshot?.counts;
  const countFor: Partial<Record<ViewId, number | undefined>> = {
    today: counts?.today,
    upcoming: counts?.scheduled,
    all: counts?.all,
    flagged: counts?.flagged,
    urgent: snapshot ? snapshot.items.filter((item) => item.urgent && !item.completed).length : undefined,
  };

  if (error && !snapshot) {
    return (
      <List isLoading={isLoading}>
        <FailureEmptyView error={error} title="Couldn't load your lists" onRetry={revalidate} />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search lists">
      <List.Section title="Smart Lists">
        {rows.map((smart) => {
          const view: ViewId = BUILT_IN_VIEWS[smart.smartListType ?? ""] ?? `smart:${smart.id}`;
          const count = smart.kind === "custom" ? smart.count : countFor[view];
          return (
            <List.Item
              key={`smart-${smart.id}`}
              id={`smart-${smart.id}`}
              icon={smartListIcon(smart)}
              title={smart.name}
              subtitle={smart.kind === "custom" ? smart.filter?.description : undefined}
              accessories={[
                ...(smart.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned in Reminders" }] : []),
                ...(count !== undefined && count !== null ? [{ text: String(count) }] : []),
              ]}
              actions={<SmartListActions smart={smart} view={view} onRefresh={revalidate} />}
            />
          );
        })}
      </List.Section>
      <List.Section title="My Lists" subtitle={pluralize(topLevel.length, "list")}>
        {topLevel.map((list) => (
          <ListItem key={list.id} list={list} snapshot={snapshot} onRefresh={revalidate} />
        ))}
      </List.Section>
      {groups.map((group) => {
        const children = lists.filter((list) => list.parentListId === group.id || list.group === group.title);
        return (
          <List.Section key={group.id} title={group.title} subtitle={pluralize(children.length, "list")}>
            <ListItem list={group} snapshot={snapshot} onRefresh={revalidate} />
            {children.map((list) => (
              <ListItem key={list.id} list={list} snapshot={snapshot} onRefresh={revalidate} />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function ListItem({ list, snapshot, onRefresh }: { list: ReminderList; snapshot?: Snapshot; onRefresh: () => void }) {
  const sections = (snapshot?.sections ?? []).filter((section) => section.listId === list.id);
  const accessories: List.Item.Accessory[] = [];
  if (list.pinned) accessories.push({ icon: Icon.Pin, tooltip: "Pinned in Reminders" });
  if (list.sharingStatus) accessories.push({ icon: Icon.TwoPeople, tooltip: "Shared" });
  if (list.isGroceries) accessories.push({ icon: Icon.Cart, tooltip: "Groceries" });
  if (sections.length)
    accessories.push({ icon: Icon.Tag, text: String(sections.length), tooltip: pluralize(sections.length, "section") });
  // A group has no count of its own: show the total of its lists.
  const count = list.isGroup
    ? (snapshot?.lists ?? [])
        .filter((child) => child.parentListId === list.id || child.group === list.title)
        .reduce((sum, child) => sum + (child.count ?? 0), 0)
    : (list.count ?? 0);
  accessories.push({ text: { value: String(count), color: count ? Color.PrimaryText : Color.SecondaryText } });
  return (
    <List.Item
      id={`list-${list.id}`}
      icon={listIcon(list)}
      title={list.title}
      keywords={sections.map((section) => section.title)}
      accessories={accessories}
      actions={<ListActions list={list} sections={sections} onRefresh={onRefresh} />}
    />
  );
}

function ListActions({
  list,
  sections,
  onRefresh,
}: {
  list: ReminderList;
  sections: Section[];
  onRefresh: () => void;
}) {
  const canPrivate = privateFeaturesEnabled();
  const target = { listId: list.id };
  const groupTarget = ["--group-id", String(list.id)];
  return (
    <ActionPanel title={list.title}>
      <ActionPanel.Section>
        <Action.Push title="Open List" icon={Icon.List} target={<RemindersView initialView={`list:${list.id}`} />} />
        {list.isGroup ? null : (
          <Action.Push
            title="New Reminder in List"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<ReminderForm defaults={{ listId: list.id }} />}
          />
        )}
        {list.isGroup ? null : (
          <Action.Push
            title="Edit List"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<ListForm list={list} />}
          />
        )}
        {canPrivate ? (
          <Action
            title={list.pinned ? "Unpin in Reminders" : "Pin in Reminders"}
            icon={list.pinned ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() =>
              withToast(
                { progress: list.pinned ? "Unpinning…" : "Pinning…", success: list.pinned ? "Unpinned" : "Pinned" },
                () => mutate(() => remctl(listTarget(list.pinned ? "list-unpin" : "list-pin", target, ["--private"]))),
              )
            }
          />
        ) : null}
        <Action.CreateQuicklink
          title="Create Quicklink to List"
          quicklink={{
            name: `Reminders: ${list.title}`,
            link: createDeeplink({ command: "show-list", arguments: { list: String(list.id) } }),
          }}
        />
      </ActionPanel.Section>
      {canPrivate && !list.isGroup ? (
        <ActionPanel.Section title="Sections">
          <Action.Push
            title="New Section"
            icon={Icon.PlusSquare}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            target={
              <NameForm
                title={`New Section in ${list.title}`}
                label="Section"
                placeholder="Errands"
                submitTitle="Create Section"
                onSubmit={(name) =>
                  runWithToast({ progress: "Creating section…", success: `Created “${name}”` }, () =>
                    mutate(() => remctl(sectionArgs("section-create", list, name, ["--private"]))),
                  )
                }
              />
            }
          />
          {sections.length ? (
            <ActionPanel.Submenu title="Rename Section" icon={Icon.Pencil}>
              {sections.map((section) => (
                <Action.Push
                  key={section.objectUUID}
                  title={section.title}
                  target={
                    <NameForm
                      title={`Rename “${section.title}”`}
                      label="Name"
                      placeholder="Section name"
                      initial={section.title}
                      submitTitle="Rename Section"
                      onSubmit={(name) =>
                        runWithToast({ progress: "Renaming…", success: `Renamed to “${name}”` }, () =>
                          mutate(() =>
                            remctl(
                              sectionArgs("section-rename", list, section.title, [
                                ...opt("--new-name", name),
                                "--private",
                              ]),
                            ),
                          ),
                        )
                      }
                    />
                  }
                />
              ))}
            </ActionPanel.Submenu>
          ) : null}
          {sections.length ? (
            <ActionPanel.Submenu title="Delete Section" icon={Icon.Trash}>
              {sections.map((section) => (
                <Action
                  key={section.objectUUID}
                  title={section.title}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      !(await confirmAlert({
                        title: `Delete section “${section.title}”?`,
                        message: "Its reminders stay in the list, outside any section.",
                        primaryAction: { title: "Delete Section", style: Alert.ActionStyle.Destructive },
                      }))
                    )
                      return;
                    await withToast({ progress: "Deleting section…", success: "Section deleted" }, () =>
                      mutate(() =>
                        remctl(sectionArgs("section-delete", list, section.title, ["--private", "--force"])),
                      ),
                    );
                  }}
                />
              ))}
            </ActionPanel.Submenu>
          ) : null}
        </ActionPanel.Section>
      ) : null}
      <ActionPanel.Section title="More">
        {canPrivate && !list.isGroup ? (
          <Action.Push
            title="Save as Template"
            icon={Icon.CopyClipboard}
            target={
              <NameForm
                title={`Save “${list.title}” as Template`}
                label="Template"
                placeholder="Weekly Review"
                initial={`${list.title} Template`}
                submitTitle="Save Template"
                onSubmit={(name) =>
                  runWithToast({ progress: "Saving template…", success: `Saved template “${name}”` }, () =>
                    remctl(["template-create", "--from-list-id", String(list.id), "--private", "--json", "--", name]),
                  )
                }
              />
            }
          />
        ) : null}
        {list.isGroup ? null : <ExportActions list={list} />}
        {canPrivate && list.isGroup ? (
          <Action.Push
            title="Rename Group"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <NameForm
                title={`Rename “${list.title}”`}
                label="Name"
                placeholder="Group name"
                initial={list.title}
                submitTitle="Rename Group"
                onSubmit={(name) =>
                  runWithToast({ progress: "Renaming group…", success: `Renamed to “${name}”` }, () =>
                    mutate(() =>
                      remctl(["group-edit", ...groupTarget, "--private", ...opt("--new-name", name), "--json"]),
                    ),
                  )
                }
              />
            }
          />
        ) : null}
        <Action.CopyToClipboard title="Copy List ID" content={String(list.id)} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="New List"
          icon={Icon.NewDocument}
          shortcut={{ modifiers: ["cmd", "opt"], key: "n" }}
          target={<ListForm />}
        />
        {canPrivate ? (
          <Action.Push
            title="New Group"
            icon={Icon.NewFolder}
            target={
              <NameForm
                title="New Group"
                label="Group"
                placeholder="Work"
                submitTitle="Create Group"
                info="Add lists to it from My Lists afterwards."
                onSubmit={(name) =>
                  runWithToast({ progress: "Creating group…", success: `Created “${name}”` }, () =>
                    mutate(() => remctl(["group-create", "--private", "--json", "--", name])),
                  )
                }
              />
            }
          />
        ) : null}
        {canPrivate ? <Action.Push title="New Smart List" icon={Icon.Stars} target={<SmartListForm />} /> : null}
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={list.isGroup ? "Delete Group" : "Delete List"}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const confirmed = await confirmAlert({
              title: `Delete “${list.title}”?`,
              message: list.isGroup
                ? "Its lists move out of the group. No reminders are deleted."
                : `This deletes the list and its ${pluralize(list.count ?? 0, "reminder")}.`,
              icon: { source: Icon.Trash, tintColor: Color.Red },
              primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
            });
            if (!confirmed) return;
            await withToast({ progress: "Deleting…", success: `Deleted “${list.title}”` }, () =>
              mutate(() =>
                remctl(
                  list.isGroup
                    ? ["group-delete", ...groupTarget, "--private", "--force", "--json"]
                    : listTarget("list-delete", target, ["--force"]),
                ),
              ),
            );
          }}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/** Section commands take the section name positionally and the list by id. */
function sectionArgs(command: string, list: ReminderList, section: string, options: string[]) {
  return [command, "--list-id", String(list.id), ...options, "--json", "--", section];
}

/** A Downloads path that keeps earlier exports, the way Finder does: "Groceries.csv", then "Groceries 2.csv". */
async function freeExportPath(name: string, format: string) {
  const base = name.replace(/[/:]/g, "-");
  for (let n = 1; ; n++) {
    const path = join(homedir(), "Downloads", `${base}${n > 1 ? ` ${n}` : ""}.${format}`);
    try {
      await access(path);
    } catch {
      return path;
    }
  }
}

function ExportActions({ list }: { list: ReminderList }) {
  const save = (format: "json" | "csv") => async () => {
    const result = await withToast({ progress: "Exporting…", success: `Exported ${list.title}` }, async () => {
      const output = await runRemctl(["export", "--list-id", String(list.id), "--format", format]);
      if (output.exitCode !== 0) throw new Error(output.stderr.trim() || "Export failed");
      const path = await freeExportPath(list.title, format);
      // "wx" refuses to replace a file that appeared since the check.
      await writeFile(path, output.stdout, { flag: "wx" });
      return path;
    });
    if (result) await showInFinder(result);
  };
  return (
    <ActionPanel.Submenu title="Export List" icon={Icon.Download}>
      <Action title="JSON" onAction={save("json")} />
      <Action title="CSV" onAction={save("csv")} />
    </ActionPanel.Submenu>
  );
}

function SmartListActions({ smart, view, onRefresh }: { smart: SmartList; view: ViewId; onRefresh: () => void }) {
  const canPrivate = privateFeaturesEnabled();
  const target = ["--smart-list-id", String(smart.id)];
  return (
    <ActionPanel title={smart.name}>
      <Action.Push title="Open Smart List" icon={Icon.List} target={<RemindersView initialView={view} />} />
      {canPrivate && (smart.kind === "custom" || BUILT_IN_VIEWS[smart.smartListType ?? ""]) ? (
        <Action
          title={smart.pinned ? "Unpin in Reminders" : "Pin in Reminders"}
          icon={smart.pinned ? Icon.PinDisabled : Icon.Pin}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() =>
            withToast(
              { progress: smart.pinned ? "Unpinning…" : "Pinning…", success: smart.pinned ? "Unpinned" : "Pinned" },
              () => mutate(() => remctl([smart.pinned ? "list-unpin" : "list-pin", ...target, "--private", "--json"])),
            )
          }
        />
      ) : null}
      {canPrivate && smart.kind === "custom" ? (
        <Action.Push
          title="Edit Smart List"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<SmartListForm smart={smart} />}
        />
      ) : null}
      {canPrivate ? (
        <Action.Push
          title="New Smart List"
          icon={Icon.Stars}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<SmartListForm />}
        />
      ) : null}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
      {canPrivate && smart.kind === "custom" ? (
        <Action
          title="Delete Smart List"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            if (
              !(await confirmAlert({
                title: `Delete “${smart.name}”?`,
                message: "Only the smart list goes. Its reminders stay where they are.",
                primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
              }))
            )
              return;
            await withToast({ progress: "Deleting…", success: `Deleted “${smart.name}”` }, () =>
              mutate(() => remctl(["smart-list-delete", ...target, "--private", "--force", "--json"])),
            );
          }}
        />
      ) : null}
    </ActionPanel>
  );
}

export default withRemctl(Command);
