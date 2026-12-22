import { useCachedPromise } from "@raycast/utils";
import { deluxhost, OpenInDeluxHost } from "./deluxhost";
import { ActionPanel, Icon, List } from "@raycast/api";

export default function SearchOrders() {
  const { isLoading, data: orders } = useCachedPromise(
    async () => {
      const res = await deluxhost.orders.list();
      return res.items;
    },
    [],
    {
      initialData: [],
    },
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Orders">
      {!isLoading && !orders.length ? (
        <List.EmptyView title="No orders yet" />
      ) : (
        orders.map((order) => (
          <List.Item
            key={order.id}
            icon={Icon.Cart}
            title={String(order.id)}
            accessories={[{ tag: order.status }]}
            actions={
              <ActionPanel>
                <OpenInDeluxHost route={`orders/${order.id}`} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
