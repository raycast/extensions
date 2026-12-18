import { Action, ActionPanel, Icon, Keyboard, List, LocalStorage, getPreferenceValues } from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getTabbyProfiles, getSections, recordLaunch, TabbyProfile } from "./utils/get-tabby-profiles";
import { launchProfile } from "./utils/launch";

function getConfigPath(): string {
  const { configPath } = getPreferenceValues<Preferences>();
  if (configPath?.trim()) return configPath.trim();
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? join(homedir(), "AppData", "Roaming");
    const localAppData = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
    const candidates = [join(appData, "tabby", "config.yaml"), join(localAppData, "tabby", "config.yaml")];
    return candidates.find(existsSync) ?? candidates[0];
  }
  return join(homedir(), "Library", "Application Support", "tabby", "config.yaml");
}

function resolveTabbyCli(): string {
  const { tabbyPath } = getPreferenceValues<Preferences>();
  if (tabbyPath && tabbyPath.trim().length > 0) {
    return tabbyPath.trim();
  }

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
    const programFiles = process.env["ProgramFiles"] ?? "C:\\Program Files";
    const candidates = [join(localAppData, "Programs", "Tabby", "Tabby.exe"), join(programFiles, "Tabby", "Tabby.exe")];
    return candidates.find((p) => existsSync(p)) ?? candidates[0];
  }

  return "/Applications/Tabby.app/Contents/MacOS/Tabby";
}

function getProfileIcon(type: string): Icon {
  switch (type) {
    case "ssh":
      return Icon.Globe;
    case "serial":
      return Icon.Link;
    case "telnet":
      return Icon.Network;
    default:
      return Icon.Terminal;
  }
}

const RECENT_KEY = "recent";
let recentUpdates = Promise.resolve();

export default function Command() {
  const path = getConfigPath();
  const { data, isLoading, revalidate } = usePromise(getTabbyProfiles, [path]);
  const {
    value: favorites = [],
    setValue: setFavorites,
    isLoading: loadingFavorites,
  } = useLocalStorage<string[]>("favorites", []);
  const {
    value: recent = [],
    setValue: setRecent,
    isLoading: loadingRecent,
  } = useLocalStorage<string[]>(RECENT_KEY, []);
  const loading = isLoading || loadingFavorites || loadingRecent;
  const sections = getSections(data?.profiles ?? [], favorites, recent);

  async function openProfile(profile: TabbyProfile) {
    try {
      await launchProfile(resolveTabbyCli(), profile.name);
    } catch (error) {
      await showFailureToast(error, { title: "Cannot Open Tabby Profile" });
      return;
    }
    const update = recentUpdates.then(async () => {
      const stored = await LocalStorage.getItem<string>(RECENT_KEY);
      const current: string[] = stored === undefined ? [] : JSON.parse(stored);
      await setRecent(recordLaunch(current, profile.id));
    });
    recentUpdates = update.catch(() => undefined);
    try {
      await update;
    } catch (error) {
      await showFailureToast(error, { title: "Cannot Save Recent Tabby Profile" });
    }
  }

  const refreshProfiles = (
    <Action
      title="Refresh Profiles"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const openConfig = (
    <Action.Open title="Open Tabby Configuration" target={path} shortcut={Keyboard.Shortcut.Common.Open} />
  );

  return (
    <List isLoading={loading} searchBarPlaceholder="Search Tabby profiles or groups...">
      {!loadingFavorites &&
        !loadingRecent &&
        sections.map((section) => (
          <List.Section key={section.key} title={section.title}>
            {section.profiles.map((profile) => {
              const favorite = favorites.includes(profile.id);
              return (
                <List.Item
                  key={profile.id}
                  id={profile.id}
                  icon={getProfileIcon(profile.type)}
                  title={profile.name}
                  subtitle={profile.type}
                  keywords={profile.group ? [profile.group] : []}
                  accessories={profile.group && section.title !== profile.group ? [{ text: profile.group }] : []}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action title="Open Profile" icon={Icon.Terminal} onAction={() => openProfile(profile)} />
                        {refreshProfiles}
                      </ActionPanel.Section>
                      <ActionPanel.Section>
                        <Action
                          title={favorite ? "Remove from Favorites" : "Add to Favorites"}
                          icon={favorite ? Icon.StarDisabled : Icon.Star}
                          shortcut={Keyboard.Shortcut.Common.Pin}
                          onAction={() =>
                            setFavorites(
                              favorite ? favorites.filter((id) => id !== profile.id) : [...favorites, profile.id],
                            )
                          }
                        />
                        {openConfig}
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))}
      {!loading && (
        <List.EmptyView
          icon={data?.error ? Icon.ExclamationMark : Icon.MagnifyingGlass}
          title={data?.error ? "Cannot Load Profiles" : "No Profiles Found"}
          description={
            data?.error ??
            (sections.length ? "Try another profile or group name." : "Create a profile in Tabby, then refresh.")
          }
          actions={
            <ActionPanel>
              {refreshProfiles}
              {openConfig}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
