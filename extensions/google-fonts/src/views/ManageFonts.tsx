import { escapeMarkdown, image } from "@chrismessina/raycast-markdown-kit";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { FontActions, type Lifecycle, lifecycleActions } from "../actions/FontActions";
import { updateAll } from "../actions/lifecycle";
import { CatalogErrorActions, cmdShift } from "../components/actions";
import { stateBadge } from "../components/badges";
import { FamilyMetadata } from "../components/FamilyMetadata";
import { useInstalled } from "../hooks/useInstalled";
import { usePreviews } from "../hooks/usePreviews";
import type { Family } from "../types/catalog";
import { fetchAbout, LICENSE_NAMES } from "../utils/about";
import { fontVersions } from "../utils/fontVersion";
import { plural, tilde } from "../utils/format";
import { canInstall } from "../utils/install";
import type { InstallState } from "../utils/installState";
import { openSearchFonts } from "../utils/launch";
import { previewPath } from "../utils/preview";
import { showFailure } from "../utils/toast";

type Row = { name: string; family: Family | undefined; state: InstallState };
type Filter = "all" | "active" | "inactive" | "outdated" | "system";

const FILTERS: { value: Filter; title: string }[] = [
  { value: "all", title: "All Installed" },
  { value: "active", title: "Active" },
  { value: "inactive", title: "Inactive" },
  { value: "outdated", title: "Update Available" },
  { value: "system", title: "In ~/Library/Fonts" },
];

const matches = (state: InstallState, filter: Filter) =>
  filter === "all" ||
  (filter === "system"
    ? state.kind === "system"
    : state.kind === "library" && (filter === "outdated" ? state.outdated : state.active === (filter === "active")));

const DATE = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" });
const size = (bytes: number) =>
  bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;

/**
 * The sidebar. Every row renders one, but only the selected row's is shown, so only that one asks
 * Google, reads its font files, and looks for its preview.
 */
function ManageDetail({
  row,
  catalog,
  selected,
}: {
  row: Row;
  catalog: "ready" | "loading" | "failed";
  selected: boolean;
}) {
  const { name, family, state } = row;
  // Same function and key as Show About, so the two share one cache.
  const about = useCachedPromise(fetchAbout, [name], { execute: selected && !!family, onError: () => undefined });
  const license = about.data ? (LICENSE_NAMES[about.data.license] ?? about.data.license) : undefined;
  const files = state.kind === "library" ? state.entry.files : state.files;
  const versions = useMemo(() => (selected ? fontVersions(files).join(", ") : ""), [selected, files]);
  const updates =
    state.kind === "system"
      ? undefined
      : !state.entry.lastModified
        ? "updates not tracked"
        : state.outdated
          ? `update from ${family?.lastModified}`
          : family
            ? "up to date"
            : undefined;
  const version = [versions, updates].filter(Boolean).join(" · ");
  const preview = selected && family ? previewPath(family) : undefined;
  // Tinted by Raycast, which follows a theme switch; environment.appearance is fixed when the command launches.
  const markdown =
    preview && existsSync(preview)
      ? image(pathToFileURL(preview).href, { alt: name, height: 72, tint: Color.PrimaryText })
      : `# ${escapeMarkdown(name)}`;
  const status =
    state.kind === "system"
      ? { text: "Always On", color: Color.Blue }
      : state.active === undefined
        ? { text: "Unknown", color: Color.SecondaryText }
        : state.active
          ? { text: "Active", color: Color.Green }
          : { text: "Inactive", color: Color.SecondaryText };
  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item text={status.text} color={status.color} />
            {state.kind === "library" && state.outdated ? (
              <List.Item.Detail.Metadata.TagList.Item text="Update Available" color={Color.Orange} />
            ) : null}
          </List.Item.Detail.Metadata.TagList>
          {family ? (
            <FamilyMetadata family={family} license={license} />
          ) : (
            <List.Item.Detail.Metadata.Label
              title="Catalog"
              text={
                catalog === "ready"
                  ? "No longer on Google Fonts"
                  : catalog === "failed"
                    ? "Couldn't load. Refresh to try again."
                    : "Loading…"
              }
            />
          )}
          <List.Item.Detail.Metadata.Separator />
          {state.kind === "system" && state.homebrew.length > 0 ? (
            <List.Item.Detail.Metadata.Label title="Managed By" text={`Homebrew (${state.homebrew.join(", ")})`} />
          ) : null}
          {version ? <List.Item.Detail.Metadata.Label title="Version" text={version} /> : null}
          {state.kind === "library" ? (
            <>
              <List.Item.Detail.Metadata.Label
                title="Installed"
                text={`${DATE.format(new Date(state.entry.installedAt))} · ${plural(state.entry.files.length, "file", "files")} · ${size(state.entry.bytes)}`}
              />
              <List.Item.Detail.Metadata.Label title="Location" text={tilde(state.entry.folder)} />
              {state.entry.missing > 0 ? (
                <List.Item.Detail.Metadata.Label
                  title="Missing"
                  text={`${plural(state.entry.missing, "file", "files")} deleted outside Raycast. Uninstall and reinstall to repair.`}
                />
              ) : null}
              {state.strays.length > 0 ? (
                <List.Item.Detail.Metadata.Label
                  title="Also in ~/Library/Fonts"
                  text="That copy is always on, so switching this one off won't remove the font."
                />
              ) : null}
            </>
          ) : (
            <>
              <List.Item.Detail.Metadata.Label
                title="Location"
                text={`${dirname(tilde(state.files[0]))} · ${plural(state.files.length, "file", "files")}`}
              />
              <List.Item.Detail.Metadata.Label
                title="Switching Off"
                text={
                  state.homebrew.length > 0
                    ? "Uninstall it in Homebrew, then install it here"
                    : state.movable
                      ? "Move it into the library first"
                      : "Not possible where it is"
                }
              />
            </>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/**
 * Installed Google Fonts, from the library and from the macOS font folders. Used by the Manage Google
 * Fonts command, and pushed from Search Fonts with `select` set to the family to start on: the whole
 * list stays reachable, and the filter starts at All Installed so the stored one can't hide that family.
 */
export function ManageFonts({
  families,
  catalogLoading = false,
  catalogError,
  retryCatalog,
  select,
  onChanged,
}: {
  families: Family[];
  catalogLoading?: boolean;
  /** Set when the catalog couldn't load: Google families in the macOS font folders can't be recognized. */
  catalogError?: string;
  retryCatalog?: () => void;
  select?: string;
  onChanged?: () => void;
}) {
  const { states, isLoading, refresh } = useInstalled(families);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(select ?? null);
  const [showDetail, setShowDetail] = useCachedState<boolean>("show-detail-manage", true);

  const byName = useMemo(() => new Map(families.map((f) => [f.family, f])), [families]);
  const rows: Row[] = useMemo(
    () =>
      [...states.entries()]
        .map(([name, state]) => ({ name, family: byName.get(name), state }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [states, byName],
  );
  const shown = rows.filter((r) => matches(r.state, filter));
  // Raycast selects the first row before onSelectionChange reports it.
  const firstShown = shown[0]?.name;
  const installedFamilies = useMemo(() => rows.flatMap((r) => (r.family ? [r.family] : [])), [rows]);
  usePreviews(installedFamilies, installedFamilies);

  // With nothing to list, the error has the whole view. With rows on screen it needs a toast, whatever the
  // filter or sidebar shows.
  const hasRows = rows.length > 0;
  useEffect(() => {
    if (catalogError && hasRows) showFailure("Couldn't load Google Fonts", catalogError).catch(() => undefined);
  }, [catalogError, hasRows]);

  const changed = async () => {
    await refresh();
    onChanged?.();
  };

  const sections: { title: string; rows: Row[] }[] = [
    { title: "Active", rows: shown.filter((r) => r.state.kind === "library" && r.state.active === true) },
    { title: "Inactive", rows: shown.filter((r) => r.state.kind === "library" && r.state.active === false) },
    { title: "Status Unknown", rows: shown.filter((r) => r.state.kind === "library" && r.state.active === undefined) },
    { title: "In ~/Library/Fonts", rows: shown.filter((r) => r.state.kind === "system") },
  ];

  const outdated = rows.flatMap((r) => (r.family && r.state.kind === "library" && r.state.outdated ? [r.family] : []));

  const viewActions = (
    <>
      <Action
        title={showDetail ? "Hide Sidebar" : "Show Sidebar"}
        icon={Icon.AppWindowSidebarRight}
        shortcut={cmdShift("d")}
        onAction={() => setShowDetail((v) => !v)}
      />
      {outdated.length > 0 ? (
        <Action
          title={`Update All (${outdated.length})`}
          icon={Icon.ArrowClockwise}
          shortcut={{
            macOS: { modifiers: ["cmd", "opt"], key: "u" },
            Windows: { modifiers: ["ctrl", "alt"], key: "u" },
          }}
          onAction={() => updateAll(outdated, changed)}
        />
      ) : null}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => {
          if (catalogError) retryCatalog?.();
          return changed();
        }}
      />
    </>
  );

  return (
    <List
      isLoading={isLoading || catalogLoading}
      isShowingDetail={shown.length > 0 && showDetail}
      selectedItemId={select}
      searchBarPlaceholder="Search installed fonts…"
      onSearchTextChange={setQuery}
      onSelectionChange={setSelected}
      filtering
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter"
          storeValue={!select}
          defaultValue={select ? "all" : undefined}
          onChange={(v) => setFilter(v as Filter)}
        >
          {FILTERS.map((f) => (
            <List.Dropdown.Item key={f.value} title={f.title} value={f.value} />
          ))}
        </List.Dropdown>
      }
    >
      {!canInstall ? (
        <List.EmptyView
          icon={Icon.Desktop}
          title="Managing Fonts Needs macOS"
          description="Search Fonts can still copy embed code and download files."
        />
      ) : isLoading || (catalogLoading && families.length === 0) ? null : catalogError && families.length === 0 ? (
        <List.EmptyView
          icon={Icon.WifiDisabled}
          title="Couldn't Load Google Fonts"
          description={catalogError}
          actions={<CatalogErrorActions error={catalogError} retry={() => retryCatalog?.()} />}
        />
      ) : rows.length === 0 ? (
        <List.EmptyView
          icon={Icon.Text}
          title="No Google Fonts Installed"
          description="Install a family from Search Fonts to manage it here."
          actions={
            <ActionPanel>
              <Action title="Open Search Fonts" icon={Icon.MagnifyingGlass} onAction={() => openSearchFonts()} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Installed Fonts Match"
          description={
            query && filter === "all"
              ? `${query} isn't installed yet.`
              : query
                ? `Nothing matches "${query}" in this filter.`
                : "Nothing installed matches this filter."
          }
          actions={
            <ActionPanel>
              <Action
                title={query ? `Search Google Fonts for "${query}"` : "Open Search Fonts"}
                icon={Icon.MagnifyingGlass}
                onAction={() => openSearchFonts(query || undefined)}
              />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) =>
        section.rows.length === 0 ? null : (
          <List.Section
            key={section.title}
            title={section.title}
            subtitle={query ? undefined : String(section.rows.length)}
          >
            {section.rows.map((row) => (
              <List.Item
                key={row.name}
                id={row.name}
                title={row.name}
                icon={stateBadge(row.state)}
                accessories={
                  showDetail || !row.family
                    ? undefined
                    : [
                        ...(row.state.kind === "system" && row.state.homebrew.length > 0
                          ? [{ tag: "Homebrew", tooltip: `Managed by Homebrew (${row.state.homebrew.join(", ")})` }]
                          : []),
                        {
                          text:
                            row.family.axes.length > 0
                              ? "Variable"
                              : plural(row.family.styles.length, "style", "styles"),
                        },
                      ]
                }
                detail={
                  <ManageDetail
                    row={row}
                    selected={(selected ?? firstShown) === row.name}
                    catalog={families.length > 0 ? "ready" : catalogError ? "failed" : "loading"}
                  />
                }
                actions={
                  row.family ? (
                    <FontActions
                      family={row.family}
                      childrenTitle="View"
                      lifecycle={{ state: row.state, onChanged: changed }}
                    >
                      {viewActions}
                    </FontActions>
                  ) : (
                    // Retired from Google Fonts: still switchable and removable, but nothing to embed or download.
                    <RetiredActions name={row.name} lifecycle={{ state: row.state, onChanged: changed }}>
                      {viewActions}
                    </RetiredActions>
                  )
                }
              />
            ))}
          </List.Section>
        ),
      )}
    </List>
  );
}

function RetiredActions({ name, lifecycle, children }: { name: string; lifecycle: Lifecycle; children?: ReactNode }) {
  const life = lifecycleActions(name, undefined, lifecycle);
  return (
    <ActionPanel>
      <ActionPanel.Section title={name}>
        {life.first}
        {life.finder}
        {life.secondary}
        {life.destructive}
      </ActionPanel.Section>
      <ActionPanel.Section title="View">{children}</ActionPanel.Section>
    </ActionPanel>
  );
}
