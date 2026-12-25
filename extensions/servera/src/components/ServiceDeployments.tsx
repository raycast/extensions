import { List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { identity, listDeployments } from "../lib/api";
import { isInProgress, type ServiceRow } from "../lib/model";
import { EmptyView, showError, useReloadWhile } from "../lib/ui";
import { DeploymentItem } from "./DeploymentItem";

/** `reloadList` reads the list below again too: a deployment changes what it says of the service. */
export function ServiceDeployments({ service, reloadList }: { service: ServiceRow; reloadList: () => void }) {
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (_identity: string, id: string, environmentId: string) =>
      listDeployments({ id, environmentId }, abortable.current?.signal),
    [identity(), service.id, service.environmentId],
    { abortable, onError: (error) => void showError("Cannot read the deployments", error) },
  );
  useReloadWhile(!!data?.some((d) => isInProgress(d.status)), revalidate);

  const reload = () => {
    revalidate();
    reloadList();
  };

  // The newest ones as they are now, for the actions of the service.
  const current = data ? { ...service, deployments: data } : service;
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${service.name} · ${service.environmentName}`}
      searchBarPlaceholder="Search the last 30 deployments"
    >
      {data?.map((d) => (
        <DeploymentItem key={d.id} service={current} deployment={d} reload={reload} />
      ))}
      {!isLoading && <EmptyView error={error} title="No Deployments" reload={revalidate} />}
    </List>
  );
}
