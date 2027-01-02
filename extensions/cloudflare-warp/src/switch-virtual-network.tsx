import { Action, ActionPanel, List, PopToRootType, showHUD } from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { LoadError } from "./load-error";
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
  try {
    await switchVirtualNetwork(id);
    await showHUD("Switched Virtual Network", {
      clearRootSearch: true,
      popToRootType: PopToRootType.Immediate,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to switch Virtual Network" });
  }
};

export default () => {
  const title = "Unable to load Virtual Networks";
  const { data, error, isLoading, revalidate } = usePromise(getVirtualNetworks, [], { failureToastOptions: { title } });
  if (error) return <LoadError title={title} error={error} retry={revalidate} />;
  const items = data ?? [];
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
