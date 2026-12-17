import { Action, ActionPanel, getApplications, List, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useVoyagerAddress } from "$lib/use-voyager";
import { checkCommandEntry, type CommandEntryState } from "$lib/voyager/command-entry";

const DOWNLOAD_URL = "https://voyager.fm/download";
const INSTALL_DESCRIPTION =
  "This extension needs the Voyager app.\nChoose Download Voyager in Actions. After installing, press Continue.";
const CHECK_FAILED_TITLE = "Couldn't Check Voyager Installation";

export function CommandEntry({ children }: { children: ReactNode }) {
  const { bundleId } = useVoyagerAddress();
  const [entry, setEntry] = useState<CommandEntryState | "checking">("checking");
  const [isRechecking, setIsRechecking] = useState(false);
  const pendingRecheck = useRef<Promise<CommandEntryState> | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void checkCommandEntry(bundleId, getApplications).then((next) => {
      if (active) setEntry(next);
    });
    return () => {
      active = false;
      pendingRecheck.current = undefined;
    };
  }, [bundleId]);

  async function recheckInstallation() {
    if (pendingRecheck.current) return;
    const request = checkCommandEntry(bundleId, getApplications);
    pendingRecheck.current = request;
    setIsRechecking(true);
    const next = await request;
    if (pendingRecheck.current !== request) return;
    pendingRecheck.current = undefined;
    setIsRechecking(false);

    if (entry !== "app_missing" || next === "ready") {
      setEntry(next);
      return;
    }

    await showToast({
      style: Toast.Style.Failure,
      title: next === "app_missing" ? "Voyager Still Isn't Installed" : CHECK_FAILED_TITLE,
    });
  }

  switch (entry) {
    case "checking":
      return <List isLoading searchBarPlaceholder="" />;
    case "ready":
      return <>{children}</>;
    case "check_failed":
      return (
        <List isLoading={isRechecking} searchBarPlaceholder="">
          <List.EmptyView
            title={CHECK_FAILED_TITLE}
            actions={
              <ActionPanel>
                <Action title="Try Again" onAction={recheckInstallation} />
              </ActionPanel>
            }
          />
        </List>
      );
    case "app_missing":
      return (
        <List searchBarPlaceholder="" filtering={false}>
          <List.EmptyView
            icon="install-icon.png"
            title="Install Voyager"
            description={isRechecking ? "Checking for Voyager…" : INSTALL_DESCRIPTION}
            actions={
              <ActionPanel>
                <Action title="Continue" onAction={recheckInstallation} />
                <Action.OpenInBrowser title="Download Voyager" url={DOWNLOAD_URL} />
              </ActionPanel>
            }
          />
        </List>
      );
  }
}
