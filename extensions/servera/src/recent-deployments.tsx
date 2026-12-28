import { List } from "@raycast/api";
import { useState } from "react";
import { DeploymentItem } from "./components/DeploymentItem";
import { deploymentWord, isInProgress, recentDeployments } from "./lib/model";
import { EmptyView } from "./lib/ui";
import { useServices } from "./lib/useServices";

export default function Command() {
  const { services, error, isLoading, reload } = useServices();
  const [filter, setFilter] = useState("all");
  const deployments = recentDeployments(services).filter(
    ({ deployment: { status } }) =>
      filter === "all" ||
      (filter === "progress" && isInProgress(status)) ||
      (filter === "failed" && deploymentWord(status).tone === "danger"),
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search the latest deployments of every service"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" onChange={setFilter}>
          <List.Dropdown.Item title="All" value="all" />
          <List.Dropdown.Item title="On Their Way" value="progress" />
          <List.Dropdown.Item title="Failed" value="failed" />
        </List.Dropdown>
      }
    >
      {deployments.map(({ service, deployment }) => (
        <DeploymentItem key={deployment.id} service={service} deployment={deployment} named reload={reload} />
      ))}
      {!isLoading && <EmptyView error={error} title="No Deployments" reload={reload} />}
    </List>
  );
}
