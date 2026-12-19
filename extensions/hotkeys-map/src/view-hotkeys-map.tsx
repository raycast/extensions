import {
  Action,
  ActionPanel,
  Detail,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchProps,
  LaunchType,
  List,
  launchCommand,
} from "@raycast/api";
import { showFailureToast, useCachedState, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  findConflicts,
  getCanonicalCombo,
  getExactModKey,
  parseComboQuery,
  heldKeys,
  KEYMAP_ORDER,
  matchesModFilter,
  modFilters,
  MODE_NAMES,
  PROFILE_NAMES,
  renderKeyboardSvg,
  type Keymap,
  type Layout,
  type Mode,
  type Profile,
} from "../assets/keyboard-map";
import {
  getComfort,
  loadHotkeys,
  shortcutRows,
  type Snapshot,
} from "./hotkeys";

const viewActions = [
  { view: "map", key: "1", icon: Icon.Keyboard },
  { view: "free", key: "2", icon: Icon.Circle },
  { view: "heatmap", key: "3", icon: Icon.BarChart },
] as const;

function EditorAction({ selectedKey }: { selectedKey?: string } = {}) {
  return (
    <Action
      title={selectedKey ? "Open Key in Editor" : "Open in Editor"}
      icon={Icon.AppWindow}
      onAction={async () => {
        try {
          await launchCommand({
            name: "open-hotkeys-map",
            type: LaunchType.UserInitiated,
            context: selectedKey ? { selectedKey } : undefined,
          });
        } catch (error) {
          await showFailureToast(error, { title: "Could not open editor" });
        }
      }}
    />
  );
}

function svgImage(options: Parameters<typeof renderKeyboardSvg>[0]) {
  const svg = renderKeyboardSvg({ ...options, theme: environment.appearance });
  return `![${MODE_NAMES[options.mode]}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

function escapeMarkdown(value: string) {
  return value.replace(/[\\`*_{}[\]()#+.!|<>~-]/g, "\\$&").replace(/\s+/g, " ");
}

function ShortcutList({
  data,
  layout,
  keymap,
  profile,
  initialId,
  pushed,
}: {
  data: Snapshot;
  layout: Layout;
  keymap: Keymap;
  profile: Profile;
  initialId?: string;
  pushed?: boolean;
}) {
  const rows = useMemo(() => shortcutRows(data), [data]);
  const [id, setId] = useState<string | null>(
    rows.find((row) => row.id === initialId)?.id ?? rows[0]?.id ?? null,
  );
  const [query, setQuery] = useState("");
  const combo = parseComboQuery(query, data.hyperIncludeShift);
  const results = useMemo(
    () =>
      combo
        ? rows.filter(
            (row) => row.hotkey && getCanonicalCombo(row.hotkey) === combo,
          )
        : rows,
    [rows, combo],
  );
  const selected =
    results.find((row) => row.id === id) ?? (combo ? results[0] : undefined);
  const h = selected?.hotkey;
  const conflicts = useMemo(
    () => findConflicts(data.hotkeys, data.layers, data.ignored),
    [data],
  );
  let markdown = "";
  if (selected) {
    const comfort = h ? getComfort(h, data.hyperIncludeShift) : undefined;
    markdown = `## ${escapeMarkdown(selected.title)}\n\n${h ? "Shortcut" : "Alias"} · **${escapeMarkdown(selected.value)}**${comfort ? ` · ${comfort}` : ""}\n\n${escapeMarkdown(selected.group)}`;
    if (h) {
      const reasons = conflicts.filter((conflict) => conflict.h === h);
      const preview = svgImage({
        mode: "map",
        groups: data.groups,
        hotkeys: [h],
        selectedKey: h.key,
        compact: true,
        held: heldKeys(getExactModKey(h), data),
        conflictKeys: reasons.map((conflict) => conflict.h.key),
        profile: h.key.startsWith("Num")
          ? "full"
          : profile === "macbook" && /^(Escape|F\d+)$/.test(h.key)
            ? "tkl"
            : profile,
        layout: h.key === "§" || h.key === "Enter2" ? "ISO" : layout,
        keymap,
      });
      markdown += `\n\n${preview}`;
      for (const conflict of reasons)
        markdown += `\n\n⚠ ${escapeMarkdown(conflict.reason)}`;
    }
  }
  if (data.fallbackWarning) {
    markdown = [`⚠️ ${data.fallbackWarning}`, markdown]
      .filter(Boolean)
      .join("\n\n");
  }
  return (
    <List
      isShowingDetail
      navigationTitle={
        pushed
          ? data.starter
            ? "Find Shortcut · Starter Map"
            : "Find Shortcut"
          : undefined
      }
      searchBarPlaceholder="Search by name, alias, or combo (e.g. cmd+shift+v)…"
      searchText={query}
      onSearchTextChange={setQuery}
      filtering={!combo}
      selectedItemId={selected?.id}
      onSelectionChange={setId}
    >
      <List.EmptyView
        title="No Matching Shortcuts"
        description={
          data.fallbackWarning ??
          "Try another name or open the editor to add bindings."
        }
        actions={
          <ActionPanel>
            {query && (
              <Action
                title="Clear Search"
                icon={Icon.MagnifyingGlass}
                onAction={() => setQuery("")}
              />
            )}
            <EditorAction />
          </ActionPanel>
        }
      />
      {results.map((row) => (
        <List.Item
          key={row.id}
          id={row.id}
          title={row.title}
          subtitle={row.value}
          keywords={[
            row.group,
            row.value,
            row.hotkey?.key || "",
            ...(row.hotkey?.mods || []),
            row.hotkey?.sub || "",
          ]}
          icon={row.hotkey ? Icon.Keyboard : Icon.Terminal}
          detail={
            row.id === selected?.id ? (
              <List.Item.Detail markdown={markdown} />
            ) : undefined
          }
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title={row.hotkey ? "Copy Shortcut" : "Copy Alias"}
                content={row.value}
              />
              <EditorAction selectedKey={row.hotkey?.key} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function ChoiceMenu<T extends string>({
  title,
  choices,
  value,
  onChange,
  shortcut,
}: {
  shortcut?: Keyboard.Shortcut;
  title: string;
  choices: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <ActionPanel.Submenu title={title} shortcut={shortcut}>
      {choices.map((choice) => (
        <Action
          key={choice.id}
          title={choice.label}
          icon={value === choice.id ? Icon.Checkmark : undefined}
          onAction={() => onChange(choice.id)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

export default function Command({
  launchContext,
}: LaunchProps<{ launchContext: { shortcutId?: string } }>) {
  const prefs = getPreferenceValues<Preferences.ViewHotkeysMap>();
  const { data, isLoading, revalidate, error } = usePromise(
    (hyperShift: boolean) => loadHotkeys(undefined, hyperShift),
    [Boolean(prefs.hyperIncludeShift)],
  );
  const [mode, setMode] = useCachedState<Mode>("map-mode", "map");
  const [profile, setProfile] = useCachedState<Profile>(
    "keyboard-profile",
    (prefs.defaultProfile as Profile) || "macbook",
  );
  const [layout, setLayout] = useCachedState<Layout>(
    "keyboard-layout",
    (prefs.defaultLayout as Layout) || "ANSI",
  );
  const [keymap, setKeymap] = useCachedState<Keymap>(
    "keyboard-keymap",
    (prefs.defaultKeymap as Keymap) || "QWERTY",
  );
  const [modifier, setModifier] = useCachedState("modifier-filter", "all");
  const conflicts = useMemo(
    () => (data ? findConflicts(data.hotkeys, data.layers, data.ignored) : []),
    [data],
  );
  if (!data || error)
    return (
      <Detail
        isLoading={isLoading}
        markdown={
          error
            ? "## Could not read the saved hotkeys\n\nOpen the editor to check your map, then refresh."
            : ""
        }
        actions={
          <ActionPanel>
            <Action
              title="Refresh Map"
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            <EditorAction />
          </ActionPanel>
        }
      />
    );
  if (launchContext?.shortcutId)
    return (
      <ShortcutList
        data={data}
        layout={layout}
        keymap={keymap}
        profile={profile}
        initialId={launchContext.shortcutId}
      />
    );
  const shown = data.hotkeys.filter((h) => matchesModFilter(h, modifier));
  const filters = modFilters(data.hyperIncludeShift);
  const filterLabel =
    filters.find((f) => f.id === modifier)?.label || "All Combos";
  const conflictKeys = conflicts
    .filter((c) => matchesModFilter(c.h, modifier))
    .map((c) => c.h.key);
  const markdown = [
    svgImage({
      layout,
      keymap,
      profile,
      mode,
      hotkeys: shown,
      groups: data.groups,
      held: heldKeys(modifier, data),
      conflictKeys,
    }),
    [
      data.starter ? "Starter map" : "Saved map",
      filterLabel,
      "`⌥1–3` Switch view",
      "`⇧⌘M` Filter",
    ].join(" · "),
    ...(data.fallbackWarning ? [`⚠️ ${data.fallbackWarning}`] : []),
    ...(mode === "free" ? ["A dot marks each free key."] : []),
    ...(mode === "heatmap"
      ? ["Stronger shading shows keys with more shortcuts."]
      : []),
    ...(conflictKeys.length
      ? [
          "**!** marks a shortcut conflict. Use Find Shortcut to see the overlap.",
        ]
      : []),
    ...(data.starter
      ? ["Open in Editor to import or sync your shortcuts."]
      : []),
  ].join("\n\n");
  return (
    <Detail
      markdown={markdown}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.Push
            title="Find Shortcut"
            icon={Icon.MagnifyingGlass}
            target={
              <ShortcutList
                data={data}
                layout={layout}
                keymap={keymap}
                profile={profile}
                pushed
              />
            }
          />
          <EditorAction />
          <ActionPanel.Section title="Views">
            {viewActions.map(({ view, key, icon }) => (
              <Action
                key={view}
                title={`Show ${MODE_NAMES[view]}`}
                icon={mode === view ? Icon.Checkmark : icon}
                shortcut={{ modifiers: ["opt"], key }}
                onAction={() => setMode(view)}
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section title="Keyboard">
            <ChoiceMenu
              title="Filter by Modifier"
              value={modifier}
              onChange={setModifier}
              choices={filters}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            />
            {modifier !== "all" && (
              <Action
                title="Clear Modifier Filter"
                icon={Icon.Eraser}
                shortcut={{ modifiers: ["cmd", "shift"], key: "0" }}
                onAction={() => setModifier("all")}
              />
            )}
            <ChoiceMenu
              title="Keyboard Layout"
              value={layout}
              onChange={setLayout}
              choices={[
                { id: "ANSI", label: "ANSI" },
                { id: "ISO", label: "ISO" },
              ]}
            />
            <ChoiceMenu
              title="Keymap"
              value={keymap}
              onChange={setKeymap}
              choices={KEYMAP_ORDER.map((id) => ({ id, label: id }))}
            />
            <ChoiceMenu
              title="Keyboard Profile"
              value={profile}
              onChange={setProfile}
              choices={(Object.keys(PROFILE_NAMES) as Profile[]).map((id) => ({
                id,
                label: PROFILE_NAMES[id],
              }))}
            />
            <Action
              title="Refresh Map"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
