import { Action, ActionPanel, Color, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { existsSync } from "fs";
import path from "path";
import { ReactElement, useState } from "react";
import { openNewTab } from "./actions";
import { ErrorEmptyView } from "./components";
import EdgeProfileDropDown from "./components/EdgeProfileDropdown";
import { DEFAULT_PROFILE_ID } from "./constants";
import { useDownloadSearch } from "./hooks/useDownloadSearch";
import { DownloadEntry, SettingsProfileOpenBehaviour } from "./types/interfaces";
import { getCurrentProfileCacheKey } from "./utils/appUtils";

const SHORTCUT_REVEAL_EXPLORER: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "e" },
  Windows: { modifiers: ["ctrl", "shift"], key: "e" },
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function resolveOpenBehaviour(raw?: string): SettingsProfileOpenBehaviour {
  if (raw === SettingsProfileOpenBehaviour.ProfileCurrent) return SettingsProfileOpenBehaviour.ProfileCurrent;
  if (raw === SettingsProfileOpenBehaviour.ProfileOriginal) return SettingsProfileOpenBehaviour.ProfileOriginal;
  return SettingsProfileOpenBehaviour.Default;
}

function DownloadListItem({ entry, profile }: { entry: DownloadEntry; profile: string }) {
  const { openTabInProfile } = getPreferenceValues<Preferences>();
  const [profileCurrent] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);

  const fileName = path.basename(entry.targetPath) || entry.targetPath;
  const folderName = path.dirname(entry.targetPath);
  const fileExists = existsSync(entry.targetPath);
  const sizeLabel = formatBytes(entry.totalBytes);
  const downloadDate = entry.startTime ? new Date(entry.startTime) : undefined;
  const validDate = downloadDate && !isNaN(downloadDate.getTime()) ? downloadDate : undefined;

  const accessories: List.Item.Accessory[] = [];
  if (entry.state === 2) {
    accessories.push({ tag: { value: "Cancelled", color: Color.Orange } });
  } else if (entry.state === 3) {
    accessories.push({ tag: { value: "Interrupted", color: Color.Red } });
  } else if (!fileExists) {
    accessories.push({ tag: { value: "Moved / Deleted", color: Color.SecondaryText } });
  }
  if (sizeLabel) {
    accessories.push({ text: sizeLabel });
  }
  if (validDate) {
    accessories.push({ date: validDate });
  }

  const sourcePageUrl = entry.tabUrl || entry.sourceUrl;

  return (
    <List.Item
      id={`${profile}-${entry.id}`}
      title={fileName}
      subtitle={folderName}
      icon={fileExists ? { fileIcon: entry.targetPath } : Icon.Document}
      accessories={accessories}
      actions={
        <ActionPanel title={fileName}>
          {fileExists ? <Action.Open title="Open File" target={entry.targetPath} /> : null}
          {fileExists ? (
            <Action.ShowInFinder
              title="Show in File Explorer"
              path={entry.targetPath}
              shortcut={SHORTCUT_REVEAL_EXPLORER}
            />
          ) : null}
          {sourcePageUrl ? (
            <Action
              title="Open Source Page in Edge"
              icon={Icon.Globe}
              onAction={async () => {
                try {
                  await openNewTab({
                    url: sourcePageUrl,
                    profileCurrent,
                    profileOriginal: profile,
                    openTabInProfile: resolveOpenBehaviour(openTabInProfile),
                  });
                } catch (err) {
                  await showFailureToast(err, { title: "Couldn't open source page" });
                }
              }}
            />
          ) : null}
          <ActionPanel.Section title="Copy">
            <Action.CopyToClipboard
              title="Copy File Path"
              content={entry.targetPath}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
            {entry.sourceUrl ? (
              <Action.CopyToClipboard
                title="Copy Download URL"
                content={entry.sourceUrl}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function Command(): ReactElement {
  const [searchText, setSearchText] = useState<string>();
  const [profile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const { data, isLoading, error, errorView, revalidate } = useDownloadSearch(profile, searchText);

  if (errorView) {
    return errorView as ReactElement;
  }

  return (
    <List
      onSearchTextChange={setSearchText}
      isLoading={isLoading}
      throttle={true}
      searchBarPlaceholder="Search Microsoft Edge downloads..."
      searchBarAccessory={<EdgeProfileDropDown />}
    >
      {error ? (
        <ErrorEmptyView title="Couldn't Load Downloads" error={error} onRetry={revalidate} />
      ) : !isLoading && (!data || data.length === 0) ? (
        <List.EmptyView
          icon={Icon.Download}
          title="No Downloads Found"
          description="Files you download in Microsoft Edge for this profile will appear here."
        />
      ) : (
        data?.map((entry) => <DownloadListItem key={entry.id} entry={entry} profile={profile} />)
      )}
    </List>
  );
}
