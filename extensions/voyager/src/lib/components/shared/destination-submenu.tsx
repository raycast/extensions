import { Action, ActionPanel, Icon, trash } from "@raycast/api";
import { dirname } from "node:path";
import { useRef, useState } from "react";
import { useVoyagerSession } from "$lib/pages/shared/voyager-session-context";
import type { BridgeDeps } from "$lib/voyager/bridge";
import { destinationSections, loadShortcuts, loadSubfolders, type Destination } from "$lib/voyager/destinations";
import { runEntryOperation, type FileSelection } from "$lib/voyager/operations";
import { useFileOperation } from "./use-file-operation";

type Mode = "copy" | "move";

type Props = {
  mode: Mode;
  source: FileSelection;
  onMutated: (destination?: string) => void;
};

type Listing = { folders: Destination[]; isLoading: boolean; loaded: boolean; complete: boolean };

/** Copy to… and Move to… browse destinations inside the Action Panel, one folder level per submenu. */
export function DestinationSubmenu({ mode, source, onMutated }: Props) {
  const { deps } = useVoyagerSession();
  const perform = useFileOperation(onMutated);
  const [search, setSearch] = useState("");
  const [shortcuts, setShortcuts] = useState<Awaited<ReturnType<typeof loadShortcuts>>>();
  const [shortcutsLoading, setShortcutsLoading] = useState(false);
  const siblings = useSubfolders(deps, dirname(source.path));
  const generation = useRef(0);

  function open() {
    const request = ++generation.current;
    setShortcutsLoading(true);
    void loadShortcuts(deps, source)
      .catch(() => ({ sections: [], incomplete: true }))
      .then((value) => {
        if (request !== generation.current) return;
        setShortcuts(value);
        setShortcutsLoading(false);
      });
    siblings.open();
  }

  async function choose(directory: FileSelection) {
    await perform(mode, () => runEntryOperation(source, { kind: mode, directory }, trash), directory.path);
  }

  const sections = destinationSections(
    source,
    [...(shortcuts?.sections ?? []), { key: "children", title: "Sibling Folders", items: siblings.folders }],
    search,
  );
  const isLoading = shortcutsLoading || siblings.isLoading;
  const loaded = shortcuts !== undefined && siblings.loaded;
  const incomplete = shortcuts?.incomplete === true || !siblings.complete;
  return (
    <ActionPanel.Submenu
      title={mode === "copy" ? "Copy to…" : "Move to…"}
      icon={mode === "copy" ? Icon.Duplicate : Icon.ArrowRightCircle}
      onOpen={open}
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearch}
    >
      {sections.map((section) => (
        <ActionPanel.Section key={section.key} title={section.title}>
          {section.items.map((destination) => (
            <FolderSubmenu
              key={destination.directory.path}
              mode={mode}
              source={source}
              destination={destination}
              deps={deps}
              onChoose={choose}
            />
          ))}
        </ActionPanel.Section>
      ))}
      {loaded && !isLoading && incomplete ? (
        <Action title="Couldn’t Load All Folders" icon={Icon.ExclamationMark} />
      ) : null}
      {loaded && !isLoading && sections.length === 0 && !incomplete ? (
        <Action
          title={search.trim() ? "No Matching Folders" : "No Folders Available"}
          icon={search.trim() ? Icon.MagnifyingGlass : Icon.Folder}
        />
      ) : null}
    </ActionPanel.Submenu>
  );
}

type FolderProps = {
  mode: Mode;
  source: FileSelection;
  destination: Destination;
  deps: BridgeDeps;
  onChoose: (directory: FileSelection) => Promise<void>;
};

/** A destination folder: its own Copy Here or Move Here first, then its subfolders one level deeper. */
function FolderSubmenu({ mode, source, destination, deps, onChoose }: FolderProps) {
  const [search, setSearch] = useState("");
  const children = useSubfolders(deps, destination.directory.path);
  const sections = destinationSections(
    source,
    [{ key: "children", title: "Subfolders", items: children.folders }],
    search,
  );
  return (
    <ActionPanel.Submenu
      title={destination.name}
      icon={Icon.Folder}
      onOpen={children.open}
      isLoading={children.isLoading}
      filtering={false}
      onSearchTextChange={setSearch}
    >
      <ActionPanel.Section>
        {destination.writable ? (
          <Action
            title={mode === "copy" ? "Copy Here" : "Move Here"}
            icon={mode === "copy" ? Icon.Duplicate : Icon.ArrowRightCircle}
            onAction={() => onChoose(destination.directory)}
          />
        ) : (
          <Action title="Read Only" icon={Icon.Lock} />
        )}
      </ActionPanel.Section>
      {sections.map((section) => (
        <ActionPanel.Section key={section.key} title={section.title}>
          {section.items.map((child) => (
            <FolderSubmenu
              key={child.directory.path}
              mode={mode}
              source={source}
              destination={child}
              deps={deps}
              onChoose={onChoose}
            />
          ))}
        </ActionPanel.Section>
      ))}
      {children.loaded && !children.isLoading && !children.complete ? (
        <Action title="Couldn’t Load All Folders" icon={Icon.ExclamationMark} />
      ) : null}
    </ActionPanel.Submenu>
  );
}

/** Loads a folder's subfolders each time its submenu opens, so new or removed folders show up. */
function useSubfolders(deps: BridgeDeps, path: string) {
  const [listing, setListing] = useState<Listing>({ folders: [], isLoading: false, loaded: false, complete: true });
  const generation = useRef(0);

  function open() {
    const request = ++generation.current;
    let replace = true;
    setListing((current) => ({ ...current, isLoading: true }));
    void loadSubfolders(deps, path, (folders) => {
      if (request !== generation.current) return;
      const first = replace;
      replace = false;
      setListing((current) => ({ ...current, folders: first ? folders : [...current.folders, ...folders] }));
    })
      .catch(() => false)
      .then((complete) => {
        if (request !== generation.current) return;
        const none = replace;
        setListing((current) => ({
          folders: none ? [] : current.folders,
          isLoading: false,
          loaded: true,
          complete,
        }));
      });
  }

  return { ...listing, open };
}
