import { Action, ActionPanel, List, PopToRootType, Toast, showHUD, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import { getVirtualNetworks, switchVirtualNetwork } from "./lib";
import { VirtualNetwork } from "./types";

const ListItem = ({
  virtualNetwork,
  onSwitchVirtualNetwork,
}: {
  virtualNetwork: VirtualNetwork;
  onSwitchVirtualNetwork: (id: string) => void;
}) => {
  const accessories = [];
  if (virtualNetwork.active) {
    accessories.push({ text: "Active" });
  }
  if (virtualNetwork.default) {
    accessories.push({ text: "Default" });
  }

  return (
    <List.Item
      key={virtualNetwork.id}
      id={virtualNetwork.id}
      title={virtualNetwork.name}
      subtitle={virtualNetwork.description}
      actions={
        <ActionPanel title="Actions">
          <Action onAction={() => onSwitchVirtualNetwork(virtualNetwork.id)} title="Switch" />
        </ActionPanel>
      }
      accessories={accessories}
    />
  );
};

const onSwitchVirtualNetwork = async (id: string) => {
  const result = await switchVirtualNetwork(id);
  await (result
    ? showHUD("Switched Virtual Network", {
        clearRootSearch: true,
        popToRootType: PopToRootType.Immediate,
      })
    : showToast({
        style: Toast.Style.Failure,
        title: "Failed to switch Virtual Network",
      }));
};

export default () => {
  const [isLoading, setIsLoading] = useState(true);
  const [items, setItems] = useState<VirtualNetwork[]>([]);

  useEffect(() => {
    setIsLoading(true);
    getVirtualNetworks()
      .then((res) => setItems(res))
      .catch((error) =>
        showToast({ style: Toast.Style.Failure, title: "Unable to load WARP configuration", message: String(error) }),
      )
      .finally(() => setIsLoading(false));
  }, []);

  if (!isLoading && items.length === 0) {
    return (
      <List searchBarPlaceholder="Search Virtual Networks" isLoading={isLoading}>
        <List.EmptyView title="No Virtual Networks found" />
      </List>
    );
  }

  return (
    <List searchBarPlaceholder="Search Virtual Networks" isLoading={isLoading}>
      {items.map((item: VirtualNetwork) => (
        <ListItem key={item.id} virtualNetwork={item} onSwitchVirtualNetwork={onSwitchVirtualNetwork} />
      ))}
    </List>
  );
};
