import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { basename } from "node:path";
import { useEffect } from "react";
import { KEY_PAGE, Setup, installHelper, installTools } from "./vpn";

const KEY_STEPS = `
1. **Device/certificate name**: anything, such as *Raycast*.
2. **Platform**: macOS.
3. **NetShield**: *Block malware, ads and trackers*.
4. **VPN Accelerator**: on. Leave **Moderate NAT** and **NAT-PMP** off unless you need them.
5. **Server**: any. The key works on every server, and this extension picks the fastest one each time.
6. Click **Create**, then **Download**.

The extension finds the file in Downloads by itself, and deletes it once your key is stored.`;

const done = { source: Icon.CheckCircle, tintColor: Color.Green };
const todo = { source: Icon.Circle, tintColor: Color.SecondaryText };

export function SetupView({
  setup,
  recheck,
}: {
  setup: Setup;
  recheck: () => void;
}) {
  // Pick up the downloaded config, installed tools and the signed-in app as they appear.
  useEffect(() => {
    const timer = setInterval(recheck, 2000);
    return () => clearInterval(timer);
  }, [recheck]);

  const keyReady = setup.installed || !!setup.config;
  const install = async () => {
    await installHelper(setup.config);
    recheck();
  };

  return (
    <List navigationTitle="Set Up Proton VPN" isShowingDetail>
      <List.Item
        title="Proton VPN app"
        icon={setup.app ? done : todo}
        detail={
          <List.Item.Detail markdown="The Proton VPN app keeps the list of servers and their current loads. Install it and sign in once; it doesn't need to stay connected, but its loads stay fresh only while it runs." />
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
        title="WireGuard tools"
        icon={setup.tools ? done : todo}
        detail={
          <List.Item.Detail
            markdown={`\`wg\` and \`wireguard-go\` run the tunnel. They come from Homebrew's \`wireguard-tools\`.${setup.brew ? "" : "\n\nInstall [Homebrew](https://brew.sh) first."}`}
          />
        }
        actions={
          !setup.tools && (
            <ActionPanel>
              {setup.brew ? (
                <Action
                  title="Install with Homebrew"
                  icon={Icon.Download}
                  onAction={async () => {
                    await installTools(setup.brew!);
                    recheck();
                  }}
                />
              ) : (
                <Action.OpenInBrowser
                  title="Get Homebrew"
                  url="https://brew.sh"
                />
              )}
            </ActionPanel>
          )
        }
      />
      <List.Item
        title="WireGuard key"
        subtitle={setup.config ? basename(setup.config) : undefined}
        icon={keyReady ? done : todo}
        detail={
          <List.Item.Detail
            markdown={
              setup.config
                ? `Found **${basename(setup.config)}** in Downloads.`
                : `Create a key on Proton's WireGuard page:\n${KEY_STEPS}`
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
        title={setup.outdated ? "Update VPN helper" : "Install VPN helper"}
        icon={setup.installed && !setup.outdated ? done : todo}
        detail={
          <List.Item.Detail markdown="Asks for your Mac password once. It stores your key so only root can read it, and installs a small helper that connects without asking for your password again. The helper accepts only a server address and key, and runs only root-owned programs." />
        }
        actions={
          setup.app &&
          setup.tools &&
          keyReady &&
          (!setup.installed || setup.outdated) && (
            <ActionPanel>
              <Action
                title={setup.outdated ? "Update Helper" : "Install Helper"}
                icon={Icon.Lock}
                onAction={install}
              />
            </ActionPanel>
          )
        }
      />
    </List>
  );
}
