import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  Toast,
  closeMainWindow,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import type { ReactNode } from "react";

import { exportForClipboard } from "./api/export";
import { type Asset, mapsUrl } from "./api/model";
import { revealInPhotos } from "./api/photos-app";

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
        <Action
          title="Copy to Clipboard"
          icon={Icon.Clipboard}
          onAction={() =>
            withExport(asset, "Couldn't copy the item", async (file) => {
              await Clipboard.copy({ file });
              await showHUD("Copied to Clipboard");
            })
          }
        />
        <Action
          title={previousApp ? `Paste to ${previousApp}` : "Paste to Active App"}
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd"], key: "return" }}
          onAction={() =>
            withExport(asset, "Couldn't paste the item", async (file) => {
              await closeMainWindow();
              await Clipboard.paste({ file });
            })
          }
        />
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
          onAction={() => revealInPhotos(asset.id).catch((e) => showFailureToast(e, { title: "Couldn't open Photos" }))}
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

/** Exports the item from Photos, with a toast while Photos works, and hands the file on. */
async function withExport(asset: Asset, failure: string, use: (file: string) => Promise<void>) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting from Photos…" });
  try {
    const file = await exportForClipboard(asset);
    await toast.hide();
    await use(file);
  } catch (error) {
    await showFailureToast(error, { title: failure });
  }
}
