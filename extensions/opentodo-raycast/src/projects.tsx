import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { request, type Project } from "./api";
function NewProject({ onCreated }: { onCreated: () => void }) {
  const { pop } = useNavigation();
  async function save(v: { name: string; description: string; flow: string }) {
    try {
      await request("/projects", {
        method: "POST",
        body: JSON.stringify({
          name: v.name,
          description: v.description,
          flow_mode: v.flow,
        }),
      });
      await showToast({ style: Toast.Style.Success, title: "Project Created" });
      onCreated();
      pop();
    } catch (e) {
      await showFailureToast(e, { title: "Could Not Create Project" });
    }
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Project" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Project name"
        autoFocus
      />
      <Form.TextArea
        id="description"
        title="Project Notes"
        placeholder="Project details (optional)"
      />
      <Form.Dropdown id="flow" title="Flow Mode" defaultValue="parallel">
        <Form.Dropdown.Item value="parallel" title="Parallel" />
        <Form.Dropdown.Item value="sequential" title="Sequential" />
        <Form.Dropdown.Item value="area" title="Ongoing Area" />
      </Form.Dropdown>
    </Form>
  );
}
export default function Projects() {
  const {
    data: response,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(
    async (key: string) => {
      void key;
      return request<{ projects: Project[] }>("/projects");
    },
    ["projects"],
    {
      failureToastOptions: {
        title: "Could Not Load Projects",
        primaryAction: {
          title: "Open Preferences",
          onAction: async () => {
            const { openExtensionPreferences } = await import("@raycast/api");
            await openExtensionPreferences();
          },
        },
      },
    },
  );
  const projects = (response?.projects ?? []).filter(
    (p) => !p.deleted_at && !p.archived,
  );
  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search Projects">
        <List.EmptyView
          title="Could Not Load Projects"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void refresh()}
              />
              <Action
                title="Open Preferences"
                icon={Icon.Gear}
                onAction={async () => {
                  const { openExtensionPreferences } =
                    await import("@raycast/api");
                  await openExtensionPreferences();
                }}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Projects">
      <List.Section title="Projects">
        {projects.map((p) => (
          <List.Item
            key={p.id}
            title={p.name}
            subtitle={p.description}
            actions={
              <ActionPanel>
                <Action
                  title="Archive Project"
                  icon={Icon.Box}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: "Archive Project?",
                        message: p.name,
                      })
                    ) {
                      try {
                        await request(`/projects/${encodeURIComponent(p.id)}`, {
                          method: "PATCH",
                          body: JSON.stringify({ archived: true }),
                        });
                        await refresh();
                      } catch (error) {
                        await showFailureToast(error, {
                          title: "Could Not Archive Project",
                        });
                      }
                    }
                  }}
                />
                <Action
                  title="Delete Project"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: "Move Project to Trash?",
                        message: p.name,
                      })
                    ) {
                      try {
                        await request(`/projects/${encodeURIComponent(p.id)}`, {
                          method: "DELETE",
                        });
                        await refresh();
                      } catch (error) {
                        await showFailureToast(error, {
                          title: "Could Not Delete Project",
                        });
                      }
                    }
                  }}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={() => void refresh()}
                />
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          title="Create Project"
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Project"
                icon={Icon.Plus}
                target={<NewProject onCreated={() => void refresh()} />}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
