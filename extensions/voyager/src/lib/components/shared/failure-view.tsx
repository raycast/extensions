import { Action, ActionPanel, Grid, List, open, showToast, Toast } from "@raycast/api";
import { openVoyagerApp } from "$lib/voyager/launcher";
import type { VoyagerAddress } from "$lib/voyager/address";
import type { BridgeFailure, FolderFailure } from "$lib/voyager/bridge";
import { failureCopy } from "$lib/voyager/copy";

type Props = {
  failure: BridgeFailure | FolderFailure;
  address: VoyagerAddress;
  onRetry: () => void;
  onGoBack?: () => void;
  viewMode?: "list" | "grid";
};

/** Shows the recovery actions available for the failure on this screen. */
export function FailureView({ failure, address, onRetry, onGoBack, viewMode }: Props) {
  const copy = failureCopy(failure);
  const EmptyView = viewMode === "grid" ? Grid.EmptyView : List.EmptyView;

  async function openVoyager() {
    if (await openVoyagerApp(address)) {
      onRetry();
    } else {
      await showToast({ style: Toast.Style.Failure, title: "Could Not Open Voyager" });
    }
  }

  async function openSystemSettings() {
    try {
      await open("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles");
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Couldn’t Open System Settings" });
    }
  }

  return (
    <EmptyView
      title={copy.title}
      description={copy.description}
      actions={
        copy.offersOpenVoyager || copy.offersOpenSettings || copy.offersRetry || onGoBack ? (
          <ActionPanel>
            {copy.offersOpenVoyager && <Action title="Open Voyager" onAction={openVoyager} />}
            {copy.offersOpenSettings && <Action title="Open System Settings" onAction={openSystemSettings} />}
            {copy.offersRetry && <Action title="Try Again" onAction={onRetry} />}
            {onGoBack && <Action title="Go Back" onAction={onGoBack} />}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
