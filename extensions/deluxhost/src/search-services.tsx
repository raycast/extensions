import { useCachedPromise } from "@raycast/utils";
import { deluxhost, OpenInDeluxHost } from "./deluxhost";
import { ActionPanel, Color, Icon, List } from "@raycast/api";

export default function SearchServices() {
  const { isLoading, data: services } = useCachedPromise(
    async () => {
      const res = await deluxhost.services.list();
      return res.items;
    },
    [],
    {
      initialData: [],
    },
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Services">
      {!isLoading && !services.length ? (
        <List.EmptyView title="No services yet" />
      ) : (
        services.map((service) => (
          <List.Item
            key={service.id}
            icon={{
              source: Icon.Dot,
              tintColor: service.status === "active" ? Color.Green : undefined,
              tooltip: service.status === "active" ? "Running" : service.status,
            }}
            title={service.name}
            subtitle={`#${service.id}`}
            actions={
              <ActionPanel>
                <OpenInDeluxHost route={`services/${service.id}`} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
