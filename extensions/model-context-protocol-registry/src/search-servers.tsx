import { LaunchProps, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { REGISTRIES } from "./registries";

type LaunchContext = {
  query?: string;
  registry?: string;
};

export default function Command(props: LaunchProps<{ launchContext: LaunchContext }>) {
  const [searchText, setSearchText] = useState(() => {
    const query = props.launchContext?.query;
    if (typeof query === "string") return query;
    return typeof props.fallbackText === "string" ? props.fallbackText : "";
  });
  const [isShowingDetail, setShowingDetail] = useCachedState("isShowingDetail", true);
  const [selectedRegistryId, setSelectedRegistryId] = useCachedState("registry", REGISTRIES[0].id);

  useEffect(() => {
    const requestedRegistryId = props.launchContext?.registry;
    if (typeof requestedRegistryId === "string" && REGISTRIES.some((registry) => registry.id === requestedRegistryId)) {
      setSelectedRegistryId(requestedRegistryId);
    }
  }, [props.launchContext?.registry]);
  const [pagination, setPagination] = useState<List.Props["pagination"]>(undefined);
  const [isLoading, setIsLoading] = useState<List.Props["isLoading"]>(undefined);

  useEffect(() => {
    setPagination(undefined);
    setIsLoading(undefined);
  }, [selectedRegistryId]);

  const selectedRegistry = useMemo(
    () => REGISTRIES.find((registry) => registry.id === selectedRegistryId) ?? REGISTRIES[0],
    [selectedRegistryId],
  );

  const RegistryComponent = selectedRegistry.component;

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={isShowingDetail}
      searchText={searchText}
      throttle={selectedRegistry?.throttle}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown tooltip="Select Registry" value={selectedRegistryId} onChange={setSelectedRegistryId}>
          {REGISTRIES.map((registry) => (
            <List.Dropdown.Item key={registry.id} icon={registry.icon} title={registry.title} value={registry.id} />
          ))}
        </List.Dropdown>
      }
    >
      <RegistryComponent
        key={selectedRegistryId}
        searchText={searchText}
        isShowingDetail={isShowingDetail}
        setShowingDetail={setShowingDetail}
        pagination={pagination}
        setPagination={setPagination}
        isLoading={isLoading}
        setIsLoading={setIsLoading}
      />
    </List>
  );
}
