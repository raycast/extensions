import {
  Action,
  ActionPanel,
  Color,
  getSelectedFinderItems,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { contractHome } from "../lib/paths";
import { FolderItem, hasOpenCodeConfig, listFolders, pinProject } from "../lib/projects";
import { recentOpenCodeProjects, updateProjectList } from "../lib/raycast";
import { ScopeList } from "./ScopeList";

const HOME = os.homedir();

function loadFolders(dir: string, showHidden: boolean) {
  return Promise.all([listFolders(dir, { showHidden, home: HOME }), hasOpenCodeConfig(dir)]);
}

/** The folder selected in Finder (or the folder of a selected file), if any. */
async function finderSelection(): Promise<string | undefined> {
  try {
    const [item] = await getSelectedFinderItems();
    if (!item) return undefined;
    const selected = item.path.replace(/\/$/, "");
    const dir = (await fs.stat(selected)).isDirectory() ? selected : path.dirname(selected);
    // A selected `.opencode` folder belongs to its parent project.
    return path.basename(dir) === ".opencode" ? path.dirname(dir) : dir;
  } catch {
    return undefined;
  }
}

/** Browse folders like in Finder, starting at `dir`, and open a project's OpenCode config. */
export function FolderBrowser({ dir, navigationTitle }: { dir: string; navigationTitle?: string }) {
  const { push } = useNavigation();
  const [showHidden, setShowHidden] = useCachedState("browser.showHidden", false);
  const { data, isLoading, error } = usePromise(loadFolders, [dir, showHidden]);
  const { data: recent } = useCachedPromise(recentOpenCodeProjects, [], { keepPreviousData: true });
  const sessions = new Map((recent ?? []).map((r) => [r.dir, r.sessions]));
  const [folders, hereHasConfig] = data ?? [[], false];
  const name = dir === HOME ? "Home" : path.basename(dir) || dir;

  async function openProject(projectDir: string) {
    await updateProjectList((list) => pinProject(list, projectDir));
    push(<ScopeList onlyProject={projectDir} />);
  }

  const browseActions = (
    <ActionPanel.Section>
      <Action
        title={showHidden ? "Hide Hidden Folders" : "Show Hidden Folders"}
        icon={showHidden ? Icon.EyeDisabled : Icon.Eye}
        shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
        onAction={() => setShowHidden(!showHidden)}
      />
      <Action
        title="Use Folder Selected in Finder"
        icon={Icon.Finder}
        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
        onAction={async () => {
          const selected = await finderSelection();
          if (selected) return openProject(selected);
          await showToast({ style: Toast.Style.Failure, title: "Nothing is selected in Finder" });
        }}
      />
      {dir !== HOME && (
        <Action.Push
          title="Go to Home Folder"
          icon={Icon.House}
          shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
          target={<FolderBrowser dir={HOME} navigationTitle="Home" />}
        />
      )}
      {dir !== "/Volumes" && (
        <Action.Push
          title="Go to Drives"
          icon={Icon.HardDrive}
          target={<FolderBrowser dir="/Volumes" navigationTitle="Drives" />}
        />
      )}
    </ActionPanel.Section>
  );

  function accessories(folderPath: string, hasConfig: boolean): List.Item.Accessory[] {
    const result: List.Item.Accessory[] = [];
    const count = sessions.get(folderPath);
    if (count) result.push({ text: String(count), icon: Icon.Bubble, tooltip: `${count} OpenCode sessions` });
    if (hasConfig) result.push({ tag: { value: "OpenCode", color: Color.Blue }, tooltip: "Has OpenCode config" });
    return result;
  }

  function folderItem(folder: FolderItem) {
    return (
      <List.Item
        key={folder.path}
        icon={{ source: folder.hasConfig ? Icon.CodeBlock : Icon.Folder, tintColor: Color.Blue }}
        title={folder.name}
        accessories={accessories(folder.path, folder.hasConfig)}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action.Push
                title="Open Folder"
                icon={Icon.ChevronRight}
                target={<FolderBrowser dir={folder.path} navigationTitle={folder.name} />}
              />
              <Action
                title="Open OpenCode Config"
                icon={Icon.Gear}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                onAction={() => openProject(folder.path)}
              />
              <Action.ShowInFinder path={folder.path} />
              <Action.CopyToClipboard
                title="Copy Path"
                content={folder.path}
                shortcut={Keyboard.Shortcut.Common.CopyPath}
              />
            </ActionPanel.Section>
            {browseActions}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List isLoading={isLoading} navigationTitle={navigationTitle} searchBarPlaceholder={`Search in ${name}`}>
      <List.EmptyView
        icon={error ? { source: Icon.XMarkCircle, tintColor: Color.Red } : Icon.Folder}
        title={error ? "Can't Open This Folder" : "No Folders Here"}
        description={error ? error.message : "Press ⌘↵ to open this folder's OpenCode config."}
        actions={
          <ActionPanel>
            <Action title="Open OpenCode Config Here" icon={Icon.Gear} onAction={() => openProject(dir)} />
            {browseActions}
          </ActionPanel>
        }
      />
      {!error && (
        <List.Section title="This Folder">
          <List.Item
            icon={{ source: Icon.Gear, tintColor: Color.Blue }}
            title={`Use ${name}`}
            subtitle={contractHome(dir)}
            accessories={accessories(dir, hereHasConfig)}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action title="Open OpenCode Config" icon={Icon.Gear} onAction={() => openProject(dir)} />
                  <Action.ShowInFinder path={dir} />
                </ActionPanel.Section>
                {browseActions}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Folders" subtitle={folders.length ? String(folders.length) : undefined}>
        {folders.map(folderItem)}
      </List.Section>
    </List>
  );
}
