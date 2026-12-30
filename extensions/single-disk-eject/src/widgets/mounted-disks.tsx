import { Action, ActionPanel, Icon, LaunchType, Toast, Widget, launchCommand, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";

import { Volume } from "../types";
import { ejectVolume, orderVolumesForWidget, readVolumes, volumePath } from "../utils";

const MAX_ITEMS = 12;
// Widget actions must finish in about 30 seconds
const EJECT_TIMEOUT_MS = 20_000;

async function loadVolumes(): Promise<Volume[]> {
  return orderVolumesForWidget(await readVolumes());
}

export default function MountedDisks() {
  const { data, isLoading, error, revalidate } = usePromise(loadVolumes);

  async function openEjectDisk() {
    try {
      await launchCommand({ name: "index", type: LaunchType.UserInitiated });
    } catch (e) {
      await showFailureToast(e, { title: "Could not open Eject Disk" });
    }
  }

  async function eject(volume: Volume) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Ejecting ${volume.name}...` });
    try {
      await ejectVolume(volume, EJECT_TIMEOUT_MS);
      toast.style = Toast.Style.Success;
      toast.title = `Successfully Ejected ${volume.name}`;
    } catch (e) {
      toast.style = Toast.Style.Failure;
      if (e instanceof Error && (e as Error & { killed?: boolean }).killed) {
        toast.title = "Eject is taking longer than expected";
        toast.message = "Check that the disk is gone before you unplug it";
      } else {
        toast.title = "Error ejecting volume. Is it in use?";
      }
    }
    void revalidate();
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Open Eject Disk" icon={Icon.List} onAction={openEjectDisk} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Could not list disks" subtitle="Refresh to try again" />
      ) : (
        <Widget.EmptyState title="No disks to show" subtitle="Mounted disks appear here" />
      )}
      {data?.slice(0, MAX_ITEMS).map((volume) => (
        <Widget.List.Item
          key={volume.name}
          id={volume.name}
          title={volume.name}
          icon={Icon.HardDrive}
          actions={
            <ActionPanel>
              <Action.ShowInFinder path={volumePath(volume)} />
              <Action title={`Eject ${volume.name}`} icon={Icon.Eject} onAction={() => eject(volume)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
