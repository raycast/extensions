import {
  Action,
  ActionPanel,
  Form,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { request, type Project } from "./api";
function NewProject() {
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
      pop();
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Create Project",
        message: String(e),
      });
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
      <Form.TextField id="name" title="Name" autoFocus />
      <Form.TextArea id="description" title="Project Notes" />
      <Form.Dropdown id="flow" title="Flow Mode" defaultValue="parallel">
        <Form.Dropdown.Item value="parallel" title="Parallel" />
        <Form.Dropdown.Item value="sequential" title="Sequential" />
        <Form.Dropdown.Item value="area" title="Ongoing Area" />
      </Form.Dropdown>
    </Form>
  );
}
export default function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    setLoading(true);
    try {
      const r = await request<{ projects: Project[] }>("/projects");
      setProjects(r.projects.filter((p) => !p.deleted_at && !p.archived));
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Load Projects",
        message: String(e),
      });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <List isLoading={loading} searchBarPlaceholder="Search Projects">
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
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: "Archive Project?",
                        message: p.name,
                      })
                    ) {
                      await request(`/projects/${encodeURIComponent(p.id)}`, {
                        method: "PATCH",
                        body: JSON.stringify({ archived: true }),
                      });
                      await refresh();
                    }
                  }}
                />
                <Action
                  title="Delete Project"
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: "Move Project to Trash?",
                        message: p.name,
                      })
                    ) {
                      await request(`/projects/${encodeURIComponent(p.id)}`, {
                        method: "DELETE",
                      });
                      await refresh();
                    }
                  }}
                />
                <Action title="Refresh" onAction={refresh} />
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
                target={<NewProject />}
                onPop={() => void refresh()}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
