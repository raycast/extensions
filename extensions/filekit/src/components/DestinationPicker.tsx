import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { useMemo, useState } from "react";
import { tildePath } from "../lib/actions/paths";
import { addFavorite, createDestinationsStore, removeFavorite } from "../lib/destinations";
import { getOpenFinderFolders } from "../lib/finder/selection";
import { browsePath, isPathQuery, spotlightFolders, standardPlaces, suggestedFolders } from "../lib/folders";
import { raycastStorage } from "../lib/storage/kv";

interface Props {
  /** Verb for the main action, such as "Move" or "Copy". */
  verb: string;
  /** Items being moved or copied. */
  sources: string[];
  onPick: (dir: string) => Promise<void>;
}

function ChooseFolderForm({ verb, onPick }: { verb: string; onPick: (dir: string) => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Choose Folder"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={`${verb} Here`}
            onSubmit={async (values: { folder: string[] }) => {
              if (values.folder[0]) {
                pop();
                await onPick(values.folder[0]);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folder"
        title="Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
      />
    </Form>
  );
}

const quiet = { onError: () => undefined };

/**
 * Picks a destination folder. Shows favorites, suggestions next to the items, open Finder windows,
 * recent and standard places. Typing a name searches your home folder with Spotlight; typing a path
 * (~/ or /) browses folders, and ⌘→ goes into the selected folder.
 */
export function DestinationPicker({ verb, sources, onPick }: Props) {
  const store = useMemo(() => createDestinationsStore(raycastStorage), []);
  const saved = usePromise(() => store.read(), [], quiet);
  const windows = usePromise(getOpenFinderFolders, [], quiet);
  const places = usePromise(standardPlaces, [], quiet);
  const suggested = usePromise(suggestedFolders, [sources], quiet);
  const [search, setSearch] = useState("");
  const pathMode = isPathQuery(search);
  const term = search.trim();
  const browsed = usePromise(browsePath, [term], { ...quiet, execute: pathMode });
  const found = usePromise((t: string) => spotlightFolders(t), [term], {
    ...quiet,
    execute: !pathMode && term.length >= 2,
  });

  const favorites = saved.data?.favorites ?? [];
  const favoritePaths = new Set(favorites.map((f) => f.path));
  const sourceParents = new Set(sources.map((s) => dirname(s)));
  const summary = sources.length === 1 ? basename(sources[0]) : `${sources.length} items`;

  const toggleFavorite = async (path: string) => {
    await saved.mutate(
      store.update((d) => (favoritePaths.has(path) ? removeFavorite(d, path) : addFavorite(d, { path }))),
    );
  };

  const shown = new Set<string>();
  const item = (path: string, section: string, title?: string) => {
    shown.add(path);
    return (
      <List.Item
        key={`${section}-${path}`}
        title={title ?? (basename(path) || "/")}
        subtitle={tildePath(dirname(path))}
        icon={favoritePaths.has(path) ? Icon.Star : Icon.Folder}
        keywords={[path, tildePath(path)]}
        accessories={sourceParents.has(path) ? [{ tag: "Current folder" }] : []}
        actions={
          <ActionPanel>
            <Action
              title={`${verb} to ${basename(path) || "/"}`}
              icon={Icon.ArrowRight}
              onAction={() => onPick(path)}
            />
            <Action
              title="Show Subfolders"
              icon={Icon.ChevronRight}
              shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
              onAction={() => setSearch(`${tildePath(path)}/`)}
            />
            <Action
              title="Go to Enclosing Folder"
              icon={Icon.ChevronLeft}
              shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
              onAction={() => setSearch(`${tildePath(dirname(dirname(path)))}/`.replace("//", "/"))}
            />
            <Action.Push
              title="Choose Another Folder…"
              icon={Icon.Finder}
              shortcut={Keyboard.Shortcut.Common.Open}
              target={<ChooseFolderForm verb={verb} onPick={onPick} />}
            />
            <Action
              title={favoritePaths.has(path) ? "Remove from Favorite Folders" : "Add to Favorite Folders"}
              icon={favoritePaths.has(path) ? Icon.StarDisabled : Icon.Star}
              shortcut={{ modifiers: ["cmd"], key: "f" }}
              onAction={() => toggleFavorite(path)}
            />
            <Action.ShowInFinder path={path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
          </ActionPanel>
        }
      />
    );
  };

  const recents = (saved.data?.recents ?? []).filter((r) => !favoritePaths.has(r));
  const loading =
    saved.isLoading ||
    windows.isLoading ||
    places.isLoading ||
    suggested.isLoading ||
    browsed.isLoading ||
    found.isLoading;

  return (
    <List
      isLoading={loading}
      navigationTitle={`${verb} ${summary}`}
      searchBarPlaceholder="Search folders by name, or type a path like ~/Developer/"
      searchText={search}
      onSearchTextChange={setSearch}
      filtering={!pathMode}
      throttle
    >
      {pathMode ? (
        <List.Section title={term} subtitle="↵ to pick · ⌘→ to open a folder">
          {(browsed.data ?? []).map((p, i) =>
            item(
              p,
              "browse",
              i === 0 && (term === "~" || term.endsWith("/")) ? `${basename(p) || "/"} (this folder)` : undefined,
            ),
          )}
        </List.Section>
      ) : (
        <>
          <List.Section title="Favorites">{favorites.map((f) => item(f.path, "fav", f.name))}</List.Section>
          <List.Section title="Suggested" subtitle="Next to the selected items">
            {(suggested.data ?? []).map((p) => item(p, "suggested"))}
          </List.Section>
          <List.Section title="Open in Finder">{(windows.data ?? []).map((p) => item(p, "win"))}</List.Section>
          <List.Section title="Recent">{recents.map((p) => item(p, "recent"))}</List.Section>
          <List.Section title="Places">{(places.data ?? []).map((p) => item(p, "place"))}</List.Section>
          {term.length >= 2 && (
            <List.Section title="Found with Spotlight" subtitle="in your home folder">
              {(found.data ?? []).filter((p) => !shown.has(p)).map((p) => item(p, "spotlight"))}
            </List.Section>
          )}
          <List.Section title="Other">
            <List.Item
              title="Choose Folder…"
              icon={Icon.Finder}
              keywords={["browse", "other"]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Choose Folder…"
                    icon={Icon.Finder}
                    target={<ChooseFolderForm verb={verb} onPick={onPick} />}
                  />
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      )}
    </List>
  );
}
