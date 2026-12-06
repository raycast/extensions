import { Action, ActionPanel, Color, Icon, List, open } from "@raycast/api";
import { basename } from "node:path";
import { useMemo, useState } from "react";
import { CreateForm } from "./components/CreateForm";
import { templateIcon } from "./components/icons";
import { useTargetFolder } from "./hooks/useTargetFolder";
import { useTypeUsage } from "./hooks/useTypeUsage";
import { useUserTemplates } from "./hooks/useUserTemplates";
import { performCreate } from "./lib/create-flow";
import { describeError, isFileKitError } from "./lib/errors";
import { showFailure } from "./lib/feedback";
import { AUTOMATION_SETTINGS_URL, assertWritableFolder, describeTarget, type TargetFolder } from "./lib/finder/context";
import { getPrefs } from "./lib/prefs";
import { starterContent } from "./lib/templates/content";
import { allTemplates, defaultNameFor, templateHint } from "./lib/templates/registry";
import { CATEGORY_ORDER, type FileTemplate } from "./lib/templates/types";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  const user = useUserTemplates();
  const templates = useMemo(
    () => allTemplates(prefs.customExtensions, user.templates),
    [prefs.customExtensions, user.templates],
  );
  const target = useTargetFolder(prefs.defaultFolder);
  const typeUsage = useTypeUsage();
  const [searchText, setSearchText] = useState("");
  const [fallbackChosen, setFallbackChosen] = useState<TargetFolder | undefined>();

  const folder = fallbackChosen ?? target.data;
  const byId = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const defaultId = typeUsage.usage.defaultType ?? prefs.defaultType;
  const favorites = typeUsage.usage.favorites.map((id) => byId.get(id)).filter((t): t is FileTemplate => Boolean(t));
  const recents = typeUsage.usage.recents
    .filter((id) => !typeUsage.usage.favorites.includes(id))
    .map((id) => byId.get(id))
    .filter((t): t is FileTemplate => Boolean(t));
  const searching = searchText.trim().length > 0;

  async function create(template: FileTemplate) {
    if (!folder) {
      return;
    }
    const name = defaultNameFor(template, prefs.defaultFileName);
    try {
      await performCreate(
        {
          kind: "file",
          dir: folder.path,
          name,
          content: starterContent(template, name, folder.path, prefs.includeStarterContent),
          executable: template.executable,
        },
        prefs,
        { templateId: template.id },
      );
    } catch (error) {
      await showFailure(error);
    }
  }

  async function createFolder() {
    if (!folder) {
      return;
    }
    try {
      await performCreate({ kind: "folder", dir: folder.path, name: "untitled folder" }, prefs);
    } catch (error) {
      await showFailure(error);
    }
  }

  async function useDefaultFolder() {
    try {
      await assertWritableFolder(prefs.defaultFolder);
      setFallbackChosen({ kind: "chosen", path: prefs.defaultFolder });
    } catch (error) {
      await showFailure(error);
    }
  }

  if (target.error && !fallbackChosen) {
    const { title, message } = describeError(target.error);
    const permission = isFileKitError(target.error) && target.error.code === "finder-permission-denied";
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={title}
          description={message}
          actions={
            <ActionPanel>
              {permission && (
                <Action
                  title="Open Automation Settings"
                  icon={Icon.Gear}
                  onAction={() => open(AUTOMATION_SETTINGS_URL)}
                />
              )}
              <Action title="Use Default Folder" icon={Icon.Folder} onAction={useDefaultFolder} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={target.revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const where = folder ? describeTarget(folder) : "…";
  const navTitle = folder ? `New File in ${basename(folder.path) || "/"}` : "New File";

  const item = (template: FileTemplate, section: string) => {
    const isFavorite = typeUsage.usage.favorites.includes(template.id);
    const accessories: List.Item.Accessory[] = [];
    if (template.id === defaultId) {
      accessories.push({ tag: { value: "Default", color: Color.Blue } });
    }
    if (isFavorite) {
      accessories.push({ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" });
    }
    return (
      <List.Item
        key={`${section}-${template.id}`}
        title={template.label}
        subtitle={templateHint(template)}
        icon={templateIcon(template)}
        keywords={[template.extension ?? "", template.fixedName ?? "", ...(template.keywords ?? [])].filter(Boolean)}
        accessories={accessories}
        actions={
          folder && (
            <ActionPanel>
              <Action
                title={`Create ${defaultNameFor(template, prefs.defaultFileName)}`}
                icon={Icon.Plus}
                onAction={() => create(template)}
              />
              <Action.Push
                title="Create with Options…"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                target={<CreateForm template={template} dir={folder.path} prefs={prefs} />}
              />
              <ActionPanel.Section>
                <Action
                  title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                  icon={isFavorite ? Icon.StarDisabled : Icon.Star}
                  shortcut={{ modifiers: ["cmd"], key: "f" }}
                  onAction={() => typeUsage.toggleFavorite(template.id)}
                />
                <Action
                  title="Set as Default Type"
                  icon={Icon.CheckCircle}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                  onAction={() => typeUsage.setDefaultType(template.id)}
                />
                <Action
                  title="New Folder"
                  icon={Icon.NewFolder}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                  onAction={createFolder}
                />
                <Action.ShowInFinder
                  title="Show Target Folder"
                  path={folder.path}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                />
              </ActionPanel.Section>
            </ActionPanel>
          )
        }
      />
    );
  };

  return (
    <List
      isLoading={target.isLoading || typeUsage.isLoading || user.isLoading}
      navigationTitle={navTitle}
      searchBarPlaceholder={`Search file types — creating in ${where}`}
      filtering
      onSearchTextChange={setSearchText}
    >
      {!searching && prefs.showFavorites && favorites.length > 0 && (
        <List.Section title="Favorites" subtitle={where}>
          {favorites.map((t) => item(t, "fav"))}
        </List.Section>
      )}
      {!searching && prefs.showRecents && recents.length > 0 && (
        <List.Section title="Recently Used" subtitle={favorites.length > 0 && prefs.showFavorites ? undefined : where}>
          {recents.map((t) => item(t, "recent"))}
        </List.Section>
      )}
      {CATEGORY_ORDER.map((category) => {
        const inCategory = templates.filter((t) => t.category === category);
        if (inCategory.length === 0) {
          return null;
        }
        return (
          <List.Section key={category} title={category} subtitle={category === "General" ? where : undefined}>
            {inCategory.map((t) => item(t, category))}
          </List.Section>
        );
      })}
      <List.Section title="Folder">
        <List.Item
          title="New Folder"
          subtitle="untitled folder"
          icon={Icon.NewFolder}
          keywords={["folder", "directory", "mkdir"]}
          actions={
            folder && (
              <ActionPanel>
                <Action title="Create Folder" icon={Icon.NewFolder} onAction={createFolder} />
                <Action.Push
                  title="Create with Options…"
                  icon={Icon.Pencil}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  target={<CreateForm dir={folder.path} prefs={prefs} />}
                />
              </ActionPanel>
            )
          }
        />
      </List.Section>
    </List>
  );
}
