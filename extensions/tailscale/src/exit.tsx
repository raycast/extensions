import { Action, ActionPanel, Icon, Keyboard, List, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { useDeviceList } from "./hooks/useDeviceList";
import { showFailure } from "./lib/errors";
import { countryFlag, isMullvad, placeName, setExitNode } from "./lib/tailscale";
import type { Device } from "./lib/types";
import { getDeviceListIcon } from "./components/deviceListIcon";

const EXIT_NODE_DOCS_URL = "https://tailscale.com/docs/features/exit-nodes";

async function switchExitNode(node: Device | undefined, allowLAN: boolean) {
  await showToast({ style: Toast.Style.Animated, title: node ? `Switching to ${node.name}` : "Turning off exit node" });
  try {
    await setExitNode(node, allowLAN);
    await showHUD(node ? `Using ${node.name} as exit node` : "Exit node turned off");
    await popToRoot();
  } catch (error) {
    await showFailure(error, "Couldn’t change the exit node");
  }
}

function subtitle(node: Device): string {
  if (isMullvad(node) && node.location) {
    return `Mullvad Exit Node - ${placeName(node.location)} ${countryFlag(node.location.CountryCode) ?? ""}`.trim();
  }
  return [node.ipv4, node.os].filter(Boolean).join(" - ");
}

export default function ExitNodeList() {
  const { data: exitNodes, isLoading, revalidate, errorView } = useDeviceList((device) => device.exitnodeoption);
  const isActive = exitNodes?.some((node) => node.exitnode);

  return (
    <List isLoading={isLoading}>
      {errorView("Couldn’t load exit nodes") ??
        (exitNodes?.length === 0 ? (
          <List.EmptyView
            icon={Icon.Globe}
            title="No exit nodes in your tailnet"
            description="Set up a device as an exit node to route your traffic through it."
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Exit Node Guide" url={EXIT_NODE_DOCS_URL} />
                <Action
                  title="Check Again"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        ) : (
          <>
            {isActive && (
              <List.Item
                title="Turn off exit node"
                icon={Icon.XMarkCircle}
                actions={
                  <ActionPanel>
                    <Action title="Turn off Exit Node" onAction={() => switchExitNode(undefined, false)} />
                  </ActionPanel>
                }
              />
            )}
            {exitNodes?.map((node) => (
              <List.Item
                key={node.key}
                title={node.name}
                subtitle={subtitle(node)}
                icon={getDeviceListIcon(node.online)}
                accessories={node.exitnode ? [{ tag: "Connected" }] : []}
                actions={
                  <ActionPanel>
                    <Action title="Use as Exit Node" onAction={() => switchExitNode(node, false)} />
                    <Action title="Use as Exit Node and Allow LAN Access" onAction={() => switchExitNode(node, true)} />
                  </ActionPanel>
                }
              />
            ))}
          </>
        ))}
    </List>
  );
}
