import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { basename } from "node:path";
import { useEffect } from "react";
import { KEY_PAGE, Setup, installHelper, installTools } from "./vpn";

const KEY_STEPS = `
1. Give it any name, such as *Raycast*, and pick **macOS**.
2. Click **Create**, then **Download**.

Any server works: the key connects to every server, and the extension picks the fastest one each time. Proton's other defaults are already right. Set **NetShield** to *Block malware, ads and trackers* if you want ad blocking too.

The extension finds the file in Downloads and deletes it once your key is stored.`;

const done = { source: Icon.CheckCircle, tintColor: Color.Green };
const todo = { source: Icon.Circle, tintColor: Color.SecondaryText };

export function SetupView({
  setup,
  recheck,
}: {
  setup: Setup;
  recheck: () => void;
}) {
  // Pick up the signed-in app and the downloaded key as they appear.
  useEffect(() => {
    const timer = setInterval(recheck, 2000);
    return () => clearInterval(timer);
  }, [recheck]);

  const keyReady = setup.installed || !!setup.config;
  const helperReady = setup.installed && !setup.outdated;
  const next = !setup.app ? "app" : !keyReady ? "key" : "install";
  const canInstall = setup.app && keyReady && (setup.tools || !!setup.brew);

  // One prompt does the rest: WireGuard tools from Homebrew if missing, then the helper and key.
  const install = async () => {
    if (!setup.tools && !(await installTools(setup.brew!))) return;
    await installHelper(setup.config);
    recheck();
  };

  return (
    <List
      navigationTitle="Set Up Proton VPN"
      isShowingDetail
      selectedItemId={next}
    >
      <List.Item
        id="app"
        title="Proton VPN app"
        icon={setup.app ? done : todo}
        detail={
          <List.Item.Detail markdown="The Proton VPN app supplies the server list and loads. Install it and sign in once. It never has to connect, and this extension opens it in the background when the loads get old." />
        }
        actions={
          <ActionPanel>
            {setup.app ? (
              <Action.Open
                title="Open Proton VPN"
                target="/Applications/ProtonVPN.app"
              />
            ) : (
              <Action.OpenInBrowser
                title="Download Proton VPN"
                url="https://protonvpn.com/download-macos"
              />
            )}
          </ActionPanel>
        }
      />
      <List.Item
        id="key"
        title="WireGuard key"
        subtitle={setup.config ? basename(setup.config) : undefined}
        icon={keyReady ? done : todo}
        detail={
          <List.Item.Detail
            markdown={
              setup.installed
                ? "Your key is installed."
                : setup.config
                  ? `Found **${basename(setup.config)}** in Downloads.`
                  : `Open Proton's WireGuard page:\n${KEY_STEPS}`
            }
          />
        }
        actions={
          !setup.installed && (
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Proton's WireGuard Page"
                url={KEY_PAGE}
              />
            </ActionPanel>
          )
        }
      />
      <List.Item
        id="install"
        title={setup.outdated ? "Update VPN helper" : "Install VPN helper"}
        icon={helperReady ? done : todo}
        detail={
          <List.Item.Detail
            markdown={`Asks for your Mac password once.${setup.tools ? "" : " First it installs `wireguard-tools` with Homebrew."} It stores your key so only root can read it, and installs a small helper that connects without asking again. The helper accepts only a server address and key, and runs only root-owned programs.${!setup.tools && !setup.brew ? "\n\nThis needs [Homebrew](https://brew.sh)." : ""}`}
          />
        }
        actions={
          !helperReady && (
            <ActionPanel>
              {canInstall && (
                <Action
                  title={setup.outdated ? "Update Helper" : "Install Helper"}
                  icon={Icon.Lock}
                  onAction={install}
                />
              )}
              {!setup.tools && !setup.brew && (
                <Action.OpenInBrowser
                  title="Get Homebrew"
                  url="https://brew.sh"
                />
              )}
            </ActionPanel>
          )
        }
      />
    </List>
  );
}
