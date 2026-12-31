import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Toast,
  Widget,
  getPreferenceValues,
  launchCommand,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { useEffect } from "react";
import { MountedShare, readMountedShares, unmountShare } from "../utils-mounted-shares";

const MAX_ITEMS = 12;
const VISIBLE_REFRESH_MS = 10_000;

function displayPath(path: string): string {
  const home = homedir();
  return path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

export default function NetworkDrives() {
  const { pref_smb_ip } = getPreferenceValues<Preferences.Widgets.NetworkDrives>();
  const { data, error, isLoading, revalidate } = usePromise(readMountedShares, [pref_smb_ip]);

  // A visible card keeps running: re-read the local mount table so mounts made elsewhere show up
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  async function unmount(share: MountedShare) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Unmounting ${share.share}` });
    try {
      await unmountShare(share.mountPoint);
      toast.style = Toast.Style.Success;
      toast.title = `Unmounted ${share.share}`;
    } catch {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't unmount ${share.share}`;
      toast.message = "It may be in use, or the server did not answer";
    }
    void revalidate();
  }

  const openCommand = (
    <Action
      title="Open List Network Drive"
      icon={Icon.List}
      onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
    />
  );

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {openCommand}
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't Read Mounts" : "No Shares Mounted"}
        subtitle={error ? "Refresh to try again" : "Mount a share in List Network Drive"}
      />
      {data?.slice(0, MAX_ITEMS).map((share) => (
        <Widget.List.Item
          key={share.mountPoint}
          id={share.mountPoint}
          title={share.share}
          subtitle={displayPath(share.mountPoint)}
          icon={Icon.HardDrive}
          actions={
            <ActionPanel>
              <Action.Open
                title="Open in Finder"
                icon={Icon.Finder}
                target={share.mountPoint}
                application="com.apple.finder"
              />
              {openCommand}
              <Action title={`Unmount ${share.share}`} icon={Icon.Eject} onAction={() => unmount(share)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
