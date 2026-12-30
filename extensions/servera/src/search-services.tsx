import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { ServiceChanges, ServiceLinks } from "./components/ServiceActions";
import { base } from "./lib/api";
import { dashboardUrl, lastDeployment, serviceWord, type ServiceRow } from "./lib/model";
import { EmptyView, ReloadAction, serviceIcon, toneColor } from "./lib/ui";
import { useServices } from "./lib/useServices";

export default function Command() {
  const { services, error, isLoading, reload } = useServices();
  const [projectId, setProjectId] = useState("");
  const projects = [...new Map(services.map((s) => [s.projectId, s.projectName]))].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const shown = projects.filter(([id]) => !projectId || id === projectId);
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search services, projects or addresses"
      searchBarAccessory={
        <List.Dropdown tooltip="Project" onChange={setProjectId} storeValue>
          <List.Dropdown.Item title="All Projects" value="" />
          <List.Dropdown.Section>
            {projects.map(([id, name]) => (
              <List.Dropdown.Item key={id} title={name} value={id} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {shown.map(([id, name]) => (
        <List.Section key={id} title={name}>
          {services
            .filter((s) => s.projectId === id)
            .map((s) => (
              <ServiceItem key={`${s.id} ${s.environmentId}`} service={s} reload={reload} />
            ))}
        </List.Section>
      ))}
      {!isLoading && (
        <EmptyView
          error={error}
          title="No Services"
          description="The API token sees no services with this name."
          reload={reload}
        />
      )}
    </List>
  );
}

function ServiceItem({ service, reload }: { service: ServiceRow; reload: () => void }) {
  const word = serviceWord(service.state);
  const last = lastDeployment(service.state);
  const accessories: List.Item.Accessory[] = [
    ...(service.changes ? [{ icon: Icon.Pencil, text: String(service.changes), tooltip: "Changes to deploy" }] : []),
    ...(last ? [{ icon: { source: Icon.Warning, tintColor: toneColor[last.tone] }, tooltip: last.label }] : []),
    { text: service.environmentName },
    { tag: { value: word.label, color: toneColor[word.tone] } },
  ];
  return (
    <List.Item
      icon={serviceIcon(service)}
      title={service.name}
      subtitle={service.hostnames[0]}
      keywords={[service.projectName, service.environmentName, word.label, ...service.hostnames]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Servera"
            icon={Icon.Globe}
            url={dashboardUrl(base(), { ...service, serviceId: service.id })}
          />
          <ServiceLinks service={service} reload={reload} />
          <ServiceChanges service={service} reload={reload} />
          <ReloadAction reload={reload} />
        </ActionPanel>
      }
    />
  );
}
