import type PublishQ from "@publishq/sdk";
import { Form, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { unwrap } from "../lib/api";
import { workspaceIcon } from "../lib/ui";

export const ALL_WORKSPACES = "";

/** Best-effort: a key without workspaces:read just hides the filter, so older keys keep working. */
export function useWorkspaces(client: PublishQ) {
  const { data } = useCachedPromise(async () => (await unwrap(client.workspaces.list())).workspaces, [], {
    onError: () => undefined,
  });
  return data ?? [];
}

export function WorkspaceListDropdown({ client, onChange }: { client: PublishQ; onChange: (id: string) => void }) {
  const workspaces = useWorkspaces(client);
  if (workspaces.length === 0) return null;
  return (
    <List.Dropdown tooltip="Workspace" storeValue onChange={onChange}>
      <List.Dropdown.Item title="All Workspaces" value={ALL_WORKSPACES} icon={Icon.AppWindowGrid2x2} />
      {workspaces.map((workspace) => (
        <List.Dropdown.Item
          key={workspace.id}
          title={workspace.name}
          value={workspace.id}
          icon={workspaceIcon(workspace.color)}
        />
      ))}
    </List.Dropdown>
  );
}

export function WorkspaceFormDropdown({
  client,
  value,
  onChange,
}: {
  client: PublishQ;
  value: string;
  onChange: (id: string) => void;
}) {
  const workspaces = useWorkspaces(client);
  if (workspaces.length === 0) return null;
  return (
    <Form.Dropdown id="workspaceId" title="Workspace" value={value} onChange={onChange}>
      <Form.Dropdown.Item title="All Workspaces" value={ALL_WORKSPACES} icon={Icon.AppWindowGrid2x2} />
      {workspaces.map((workspace) => (
        <Form.Dropdown.Item
          key={workspace.id}
          title={`${workspace.name} (${workspace.accountCount})`}
          value={workspace.id}
          icon={workspaceIcon(workspace.color)}
        />
      ))}
    </Form.Dropdown>
  );
}
