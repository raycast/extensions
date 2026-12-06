import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  getSelectedText,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { request } from "./api";

type Note = {
  id: string;
  title: string;
  description?: string;
  project_id?: string;
  labels?: string[];
  deleted_at?: string | null;
};
type Project = { id: string; name: string };

function CreateNote() {
  const { pop } = useNavigation();
  const {
    data: projectResponse,
    isLoading: projectsLoading,
    error: projectsError,
  } = usePromise(
    async () => request<{ projects: Project[] }>("/projects"),
    [],
    { failureToastOptions: { title: "Could Not Load Projects" } },
  );
  const projects = projectResponse?.projects ?? [];
  async function submit(v: {
    title: string;
    description: string;
    project: string;
  }) {
    try {
      await request("/notes", {
        method: "POST",
        body: JSON.stringify({
          title: v.title,
          description: v.description,
          ...(v.project ? { project_id: v.project } : {}),
        }),
      });
      await showToast({ style: Toast.Style.Success, title: "Note Created" });
      pop();
    } catch (e) {
      await showFailureToast(e, { title: "Could Not Create Note" });
    }
  }
  return (
    <Form
      isLoading={projectsLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Note" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Note title"
        autoFocus
      />
      <Form.TextArea
        id="description"
        title="Markdown Content"
        placeholder="Write your note in Markdown (optional)"
      />
      {projectsError && (
        <Form.Description
          title="Projects Unavailable"
          text="Project choices could not be loaded. You can still create a personal note."
        />
      )}
      <Form.Dropdown id="project" title="Project">
        <Form.Dropdown.Item value="" title="Personal Note" />
        {projects.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={p.name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

export default function Notes() {
  const {
    data: response,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(
    async (key: string) => {
      void key;
      return request<{ notes: Note[] }>("/notes");
    },
    ["notes"],
    {
      failureToastOptions: {
        title: "Could Not Load Notes",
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
  const notes = (response?.notes ?? []).filter((n) => !n.deleted_at);
  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search Notes">
        <List.EmptyView
          title="Could Not Load Notes"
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
    <List isLoading={isLoading} searchBarPlaceholder="Search Notes">
      <List.EmptyView
        title="No Notes"
        actions={
          <ActionPanel>
            <Action.Push
              title="Create Note"
              target={<CreateNote />}
              onPop={() => void refresh()}
            />
          </ActionPanel>
        }
      />
      <List.Section title="Notes">
        {notes.map((n) => (
          <List.Item
            key={n.id}
            title={n.title}
            subtitle={n.description?.slice(0, 100)}
            actions={
              <ActionPanel>
                <Action
                  title="Append to Note"
                  onAction={async () => {
                    try {
                      const text = await getSelectedText();
                      if (!text.trim()) {
                        await showToast({
                          style: Toast.Style.Failure,
                          title: "No Text Selected",
                          message:
                            "Select text in another app, then try again.",
                        });
                        return;
                      }
                      await request(
                        `/notes/${encodeURIComponent(n.id)}/append`,
                        { method: "POST", body: JSON.stringify({ text }) },
                      );
                      await showToast({
                        style: Toast.Style.Success,
                        title: "Content Appended",
                        message: n.title,
                      });
                    } catch (e) {
                      await showFailureToast(e, {
                        title: "Could Not Append to Note",
                      });
                    }
                  }}
                />
                <Action
                  title="Delete Note"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: "Move Note to Trash?",
                        message: n.title,
                      })
                    ) {
                      try {
                        await request(`/notes/${encodeURIComponent(n.id)}`, {
                          method: "DELETE",
                        });
                        await refresh();
                      } catch (error) {
                        await showFailureToast(error, {
                          title: "Could Not Delete Note",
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
      </List.Section>
      <List.Item
        title="Create Note"
        actions={
          <ActionPanel>
            <Action.Push
              title="Create Note"
              target={<CreateNote />}
              onPop={() => void refresh()}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
