import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { type ReactNode, useState } from "react";

import { type Asset, mapsUrl, readsText } from "./api/model";
import { AlbumPicker } from "./add-to-album";
import {
  copyItem,
  copyText,
  exportItem,
  openInPhotos,
  openWithApps,
  pasteItem,
  setAsDesktopPicture,
  toggleFavorite,
} from "./asset-flows";
import { showActionFailure } from "./failure";

export type AssetActionsProps = {
  asset: Asset;
  previousApp?: string;
  /** The place's name once Details has read it, for Maps' pin. */
  place?: string;
  /** The view Show Details opens. */
  details?: ReactNode;
  /** The item has something for Quick Look to show (a grid item's `quickLook`). */
  quickLook?: boolean;
  onRefresh?: () => void;
  /** Actions on the view rather than the item, shown with Refresh. */
  viewActions?: ReactNode;
};

/** What can be done with an item, the same in the grid and in its details. */
export function AssetActions({
  asset,
  previousApp,
  place,
  details,
  quickLook,
  onRefresh,
  viewActions,
}: AssetActionsProps) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action title="Copy to Clipboard" icon={Icon.Clipboard} onAction={() => copyItem(asset)} />
        <Action
          title={previousApp ? `Paste to ${previousApp}` : "Paste to Active App"}
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd"], key: "return" }}
          onAction={() => pasteItem(asset)}
        />
        {readsText(asset) ? (
          <Action
            title="Copy Text"
            icon={Icon.Text}
            shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
            onAction={() => copyText(asset)}
          />
        ) : null}
        {details ? (
          <Action.Push
            title="Show Details"
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            target={details}
          />
        ) : null}
        <Action
          title="Open in Photos"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openInPhotos(asset)}
        />
        {asset.location ? (
          <Action.OpenInBrowser
            title="Show in Maps"
            icon={Icon.Map}
            shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            url={mapsUrl(asset.location, place)}
          />
        ) : null}
        {quickLook ? <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} /> : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={asset.favorite ? "Remove from Favorites" : "Add to Favorites"}
          icon={asset.favorite ? Icon.HeartDisabled : Icon.Heart}
          shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
          onAction={() => toggleFavorite(asset)}
        />
        <Action.Push
          title="Add to Album"
          icon={Icon.Layers}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          target={<AlbumPicker asset={asset} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Export"
          icon={Icon.Download}
          shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          onAction={() => exportItem(asset, false)}
        />
        <Action
          title="Export Unmodified Original"
          icon={Icon.Download}
          shortcut={{ modifiers: ["cmd", "opt", "shift"], key: "e" }}
          onAction={() => exportItem(asset, true)}
        />
        <OpenWithSubmenu asset={asset} />
        {asset.kind === "photo" ? (
          <Action
            title="Set as Desktop Picture"
            icon={Icon.Desktop}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
            onAction={() => setAsDesktopPicture(asset)}
          />
        ) : null}
      </ActionPanel.Section>
      {onRefresh || viewActions ? (
        <ActionPanel.Section>
          {viewActions}
          {onRefresh ? (
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          ) : null}
        </ActionPanel.Section>
      ) : null}
    </ActionPanel>
  );
}

/**
 * Open with: the item is exported when the submenu first opens, then listed with the apps that open
 * the exported file. `Action.OpenWith` needs the file before the menu shows, which would mean an
 * export for every item on screen.
 */
function OpenWithSubmenu({ asset }: { asset: Asset }) {
  const [opened, setOpened] = useState(false);
  const { data, isLoading, revalidate } = usePromise(openWithApps, [asset], {
    execute: opened,
    onError: (error) => {
      // Closed again, so opening the submenu next time tries again.
      setOpened(false);
      void showActionFailure(error, "Couldn't export the item");
    },
  });
  return (
    <ActionPanel.Submenu
      title="Open with"
      icon={Icon.AppWindowList}
      shortcut={Keyboard.Shortcut.Common.OpenWith}
      isLoading={isLoading}
      // Each later open looks again: an edit made in Photos since, or a file newer exports made way for.
      onOpen={() => (opened ? revalidate() : setOpened(true))}
    >
      {/* Until that look is done, the apps of the file it may replace are not offered. */}
      {isLoading
        ? null
        : data?.apps.map((app) => (
            <Action.Open
              key={app.path}
              title={app.name}
              icon={{ fileIcon: app.path }}
              target={data.file}
              application={app}
            />
          ))}
    </ActionPanel.Submenu>
  );
}
