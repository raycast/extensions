import { Action, ActionPanel, Icon, List, showHUD, showToast, Toast, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { appIconPath, getApps, mirrorApp, PhoneApp, readUserSettings } from "./lib/sefirah";

async function mirror(app: PhoneApp) {
  if (!readUserSettings().ScrcpyPath) {
    await showToast({
      style: Toast.Style.Failure,
      title: "scrcpy isn't set up",
      message: "Set the scrcpy path in Sefirah's settings to mirror apps.",
    });
    return;
  }
  try {
    await mirrorApp(app.packageName);
    await showHUD(`Mirroring ${app.name}`);
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't mirror app", message: String(e) });
  }
}

export default function MirrorApp() {
  const { data, isLoading } = useCachedPromise(getApps);
  const pinned = (data ?? []).filter((a) => a.pinned);
  const rest = (data ?? []).filter((a) => !a.pinned);

  const item = (app: PhoneApp) => {
    const icon = appIconPath(app.deviceId, app.packageName);
    return (
      <List.Item
        key={app.key}
        icon={icon ? { source: icon } : Icon.AppWindow}
        title={app.name}
        subtitle={app.packageName}
        keywords={[app.packageName]}
        accessories={app.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned in Sefirah" }] : []}
        actions={
          <ActionPanel>
            <Action title="Mirror App" icon={Icon.Monitor} onAction={() => mirror(app)} />
            <Action.CopyToClipboard title="Copy Package Name" content={app.packageName} />
            <Action.CopyToClipboard
              title="Copy Sefirah Link"
              content={`sefirah://${app.packageName}`}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search phone apps">
      <List.EmptyView
        icon={Icon.AppWindow}
        title="No apps"
        description="Sefirah syncs your phone's app list once the phone connects."
      />
      <List.Section title="Pinned">{pinned.map(item)}</List.Section>
      <List.Section title="All Apps" subtitle={String(rest.length)}>
        {rest.map(item)}
      </List.Section>
    </List>
  );
}
