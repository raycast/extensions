import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { requireBodyVersion } from "./api/compatibility";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import type {
  FlowMode,
  Project,
  ProjectCreateInput,
  Workspace,
} from "./api/types";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import { TaskForm } from "./components/TaskForm";
import { TaskListItem } from "./components/TaskListItem";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { isEncryptedValue, requireWritableText, safeText } from "./lib/e2ee";
import { projectListTasks } from "./lib/task-lists";
import { commandShortcut, shortcutLabels, getProjectIcon } from "./lib/ui";
import { getProjectWebUrl } from "./lib/urls";
import { WorkspacePartitioner, getWriteWorkspaceId } from "./lib/workspaces";

function CreateProjectForm({
  workspace,
  wsProjects,
  onCreated,
}: {
  workspace: Workspace | undefined;
  wsProjects: Project[];
  onCreated: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [parentId, setParentId] = useState("");
  const [flowMode, setFlowMode] = useState<string>("parallel");
  const [color, setColor] = useState("#2563eb");
  const [reusable, setReusable] = useState(false);
  const [aisles, setAisles] = useState(false);
  const [billable, setBillable] = useState(false);

  async function handleSubmit() {
    if (!name.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Project name is required",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      const writeWsId = getWriteWorkspaceId(workspace, {
        isScopedToken: client.isWorkspaceScopedToken,
      });
      const payload: ProjectCreateInput = {
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(parentId
          ? { parent_id: parentId }
          : writeWsId
            ? { workspace_id: writeWsId }
            : {}),
        flow_mode: flowMode as FlowMode,
        color,
        reusable,
        ...(reusable ? { aisles } : {}),
        billable,
      };
      requireWritableText(await client.getMe());
      const created = await client.createProject(payload);
      await showToast({
        style: Toast.Style.Success,
        title: `Created project "${safeText(created.name)}"`,
        message: safeText(workspace?.name),
      });
      await onCreated();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to create project" });
    }
  }

  return (
    <Form
      navigationTitle={`Create Project${workspace ? ` · ${safeText(workspace.name)}` : ""}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Project"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Project or list name…"
        value={name}
        onChange={setName}
        autoFocus
      />
      <Form.TextArea
        id="description"
        title="Project Note (Markdown)"
        placeholder="Context, links, goals shown above tasks…"
        value={description}
        onChange={setDescription}
      />
      <Form.Dropdown
        id="parent"
        title="Parent Project"
        value={parentId}
        onChange={setParentId}
      >
        <Form.Dropdown.Item value="" title="Top-Level Project" />
        {wsProjects
          .filter((p) => !p.archived)
          .map((p) => (
            <Form.Dropdown.Item
              key={p.id}
              value={p.id}
              title={safeText(p.name)}
            />
          ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="flow"
        title="Flow Mode"
        value={flowMode}
        onChange={setFlowMode}
      >
        <Form.Dropdown.Item
          value="parallel"
          title="Parallel — all tasks available at once"
        />
        <Form.Dropdown.Item
          value="sequential"
          title="Sequential — one step at a time"
        />
        <Form.Dropdown.Item
          value="area"
          title="Area — ongoing responsibility (never finishes)"
        />
      </Form.Dropdown>
      <Form.Dropdown id="color" title="Color" value={color} onChange={setColor}>
        <Form.Dropdown.Item value="#2563eb" title="Blue" />
        <Form.Dropdown.Item value="#059669" title="Emerald" />
        <Form.Dropdown.Item value="#7c3aed" title="Purple" />
        <Form.Dropdown.Item value="#ea580c" title="Orange" />
        <Form.Dropdown.Item value="#dc2626" title="Red" />
        <Form.Dropdown.Item value="#475569" title="Slate" />
      </Form.Dropdown>
      <Form.Checkbox
        id="reusable"
        label="Reusable list (groceries, packing — auto-reopens items)"
        value={reusable}
        onChange={setReusable}
      />
      {reusable && (
        <Form.Checkbox
          id="aisles"
          label="Auto-sort items into grocery aisles"
          value={aisles}
          onChange={setAisles}
        />
      )}
      <Form.Checkbox
        id="billable"
        label="Billable project"
        value={billable}
        onChange={setBillable}
      />
    </Form>
  );
}

function CreateSectionForm({
  project,
  onCreated,
}: {
  project: Project;
  onCreated: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const [flowMode, setFlowMode] = useState<string>("");

  async function handleSubmit() {
    if (!name.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Section name is required",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      requireWritableText(await client.getMe());
      await client.createSection({
        name: name.trim(),
        project_id: project.id,
        ...(flowMode
          ? { flow_mode: flowMode as "parallel" | "sequential" }
          : {}),
      });
      await showToast({
        style: Toast.Style.Success,
        title: `Created section "${safeText(name.trim())}"`,
      });
      await onCreated();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to create section" });
    }
  }

  return (
    <Form
      navigationTitle={`New Section · ${safeText(project.name)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Section"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Section Name"
        placeholder="e.g. Backlog, In Progress, Done"
        value={name}
        onChange={setName}
        autoFocus
      />
      <Form.Dropdown
        id="flow"
        title="Flow Override"
        value={flowMode}
        onChange={setFlowMode}
      >
        <Form.Dropdown.Item value="" title="Inherit from Project" />
        <Form.Dropdown.Item value="parallel" title="Parallel" />
        <Form.Dropdown.Item value="sequential" title="Sequential" />
      </Form.Dropdown>
    </Form>
  );
}

function EditProjectNoteForm({
  project,
  onSaved,
}: {
  project: Project;
  onSaved: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const locked = isEncryptedValue(project.description);
  const [description, setDescription] = useState(
    locked ? "" : (project.description ?? ""),
  );
  if (locked) {
    return (
      <Detail markdown="This project note is encrypted. Edit it in OpenTodo." />
    );
  }

  async function handleSubmit() {
    try {
      const client = getOpenTodoClient();
      requireWritableText(await client.getMe(), project.description);
      await client.updateProject(
        project.id,
        { description },
        { ifMatch: requireBodyVersion(project.body_version) },
      );
      await showToast({
        style: Toast.Style.Success,
        title: "Project note updated",
      });
      await onSaved();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to save project note" });
    }
  }

  return (
    <Form
      navigationTitle={`Project Note · ${safeText(project.name)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Project Note"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="description"
        title="Markdown Note"
        placeholder="Project goals, key links, or reference notes…"
        value={description}
        onChange={setDescription}
        autoFocus
      />
    </Form>
  );
}

function QuickAddReusableForm({
  project,
  onAdded,
}: {
  project: Project;
  onAdded: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [items, setItems] = useState("");

  async function handleSubmit() {
    const lines = items
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter one or more items",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      requireWritableText(await client.getMe());
      let reopened = 0;
      let created = 0;
      for (const line of lines) {
        const res = await client.createTask({
          title: line,
          project_id: project.id,
          reuse: true,
        });
        if (res.reused === "reopened") reopened++;
        else if (!res.reused) created++;
      }
      await showToast({
        style: Toast.Style.Success,
        title: `Updated ${safeText(project.name)}`,
        message: `${created} new, ${reopened} reopened`,
      });
      await onAdded();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to add items" });
    }
  }

  return (
    <Form
      navigationTitle={`Quick Add · ${safeText(project.name)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add / Reopen Items"
            icon={Icon.Cart}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="items"
        title="Items (one per line)"
        placeholder={"Milk\nOat bread\nCoffee beans"}
        value={items}
        onChange={setItems}
        autoFocus
      />
      <Form.Description text="OpenTodo automatically reopens matching completed items instead of creating duplicates." />
    </Form>
  );
}

function ProjectTasksScreen({
  project,
  partitioner,
  onRefresh,
}: {
  project: Project;
  partitioner: WorkspacePartitioner;
  onRefresh: () => Promise<void>;
}) {
  const { data, isLoading, revalidate, optimisticMutate } = useOpenTodoData();
  const workspaces = data?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces);

  const projectTasks = useMemo(
    () =>
      projectListTasks(data?.tasks ?? [], data?.sections ?? []).filter(
        (t) =>
          t.project_id === project.id &&
          !t.deleted_at &&
          !t.completed_at &&
          !t.parent_id,
      ),
    [data?.tasks, data?.sections, project.id],
  );
  const projectSections = useMemo(
    () =>
      (data?.sections ?? [])
        .filter(
          (s) =>
            s.project_id === project.id &&
            !s.deleted_at &&
            s.archived_at == null,
        )
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [data?.sections, project.id],
  );

  const refreshAll = async () => {
    await Promise.all([revalidate(), onRefresh()]);
  };

  return (
    <List
      isLoading={isLoading || !wsState.isLoaded}
      navigationTitle={safeText(project.name)}
      searchBarPlaceholder="Filter project tasks…"
    >
      {projectTasks.length === 0 ? (
        <List.EmptyView
          icon={getProjectIcon(project)}
          title={`No open tasks in ${safeText(project.name)}`}
          description={`Press ${shortcutLabels.create} to add a task.`}
          actions={
            <ActionPanel>
              {data && (
                <Action.Push
                  title="Add Task to Project"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={
                    <TaskForm
                      mode="create"
                      me={data.me}
                      initialProjectId={project.id}
                      workspaces={workspaces}
                      activeWorkspaceId={partitioner.getProjectWorkspaceId(
                        project,
                      )}
                      projects={data.projects}
                      sections={data.sections}
                      labels={data.labels}
                      partitioner={partitioner}
                      onSaved={refreshAll}
                    />
                  }
                />
              )}
              {project.reusable && (
                <Action.Push
                  title="Quick Add Reusable Items"
                  icon={Icon.Cart}
                  target={
                    <QuickAddReusableForm
                      project={project}
                      onAdded={refreshAll}
                    />
                  }
                />
              )}
            </ActionPanel>
          }
        />
      ) : (
        <>
          {projectTasks.filter((t) => !t.section_id).length > 0 && (
            <List.Section
              title={projectSections.length > 0 ? "No Section" : "Tasks"}
            >
              {projectTasks
                .filter((t) => !t.section_id)
                .map((task) => (
                  <TaskListItem
                    key={task.id}
                    task={task}
                    allTasks={data!.tasks}
                    workspaces={workspaces}
                    selectedWorkspaceId={wsState.selectedId}
                    projects={data!.projects}
                    sections={data!.sections}
                    labels={data!.labels}
                    fields={data!.fields}
                    runningEntry={data!.runningEntry}
                    partitioner={partitioner}
                    onSelectWorkspace={wsState.setActiveWorkspace}
                    onRefresh={refreshAll}
                    optimisticMutate={optimisticMutate}
                  />
                ))}
            </List.Section>
          )}
          {projectSections.map((sec) => {
            const secTasks = projectTasks.filter(
              (t) => t.section_id === sec.id,
            );
            if (secTasks.length === 0) return null;
            return (
              <List.Section key={sec.id} title={safeText(sec.name)}>
                {secTasks.map((task) => (
                  <TaskListItem
                    key={task.id}
                    task={task}
                    allTasks={data!.tasks}
                    workspaces={workspaces}
                    selectedWorkspaceId={wsState.selectedId}
                    projects={data!.projects}
                    sections={data!.sections}
                    labels={data!.labels}
                    fields={data!.fields}
                    runningEntry={data!.runningEntry}
                    partitioner={partitioner}
                    onSelectWorkspace={wsState.setActiveWorkspace}
                    onRefresh={refreshAll}
                    optimisticMutate={optimisticMutate}
                  />
                ))}
              </List.Section>
            );
          })}
        </>
      )}
    </List>
  );
}

export default function ProjectsCommand() {
  const prefs = getExtensionPreferences();
  const { data, isLoading, error, revalidate, partitioner } = useOpenTodoData();
  const workspaces = data?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: false });
  const [filterMode, setFilterMode] = useState<
    "active" | "reusable" | "archived"
  >("active");

  const activeWsId =
    wsState.activeWorkspace?.id ?? partitioner?.defaultWorkspaceId ?? "";

  const wsProjects = useMemo(() => {
    if (!data || !partitioner) return [];
    const all = partitioner
      .filterProjects(data.projects, activeWsId)
      .filter((p) => !p.deleted_at);
    return all
      .filter((p) => {
        if (filterMode === "archived") return Boolean(p.archived);
        if (filterMode === "reusable")
          return !p.archived && Boolean(p.reusable);
        return !p.archived;
      })
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }, [data, partitioner, activeWsId, filterMode]);

  const projectById = useMemo(
    () => new Map((data?.projects ?? []).map((p) => [p.id, p])),
    [data?.projects],
  );

  const openTaskCountByProject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of projectListTasks(data?.tasks ?? [], data?.sections ?? [])) {
      if (!t.deleted_at && !t.completed_at && t.project_id) {
        counts.set(t.project_id, (counts.get(t.project_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [data?.tasks, data?.sections]);

  return (
    <List
      isLoading={isLoading || !wsState.isLoaded}
      searchBarPlaceholder={`Search projects & reusable lists… (${shortcutLabels.switchWorkspace} switch workspace)`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Projects"
          value={filterMode}
          onChange={(v) => setFilterMode(v as typeof filterMode)}
        >
          <List.Dropdown.Item
            title="Active Projects"
            value="active"
            icon={Icon.Folder}
          />
          <List.Dropdown.Item
            title="Reusable Lists"
            value="reusable"
            icon={Icon.Cart}
          />
          <List.Dropdown.Item
            title="Archived"
            value="archived"
            icon={Icon.Box}
          />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <OpenTodoErrorView
          error={error}
          title="Could not load projects"
          onRetry={revalidate}
        />
      ) : !wsState.isLoaded || !data ? null : wsProjects.length === 0 ? (
        <List.EmptyView
          icon={Icon.Folder}
          title={`No ${filterMode} projects in ${safeText(wsState.activeWorkspace?.name, "workspace")}`}
          description={`Press ${shortcutLabels.create} to create a project or ${shortcutLabels.switchWorkspace} to switch workspace.`}
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Project"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <CreateProjectForm
                    workspace={wsState.activeWorkspace}
                    wsProjects={wsProjects}
                    onCreated={async () => {
                      await revalidate();
                    }}
                  />
                }
              />
              <WorkspaceSwitcherAction
                workspaces={workspaces}
                selectedId={wsState.selectedId}
                onSelect={wsState.setActiveWorkspace}
              />
            </ActionPanel>
          }
        />
      ) : (
        wsProjects.map((project) => {
          const parent = project.parent_id
            ? projectById.get(project.parent_id)
            : undefined;
          const count = openTaskCountByProject.get(project.id) ?? 0;
          const accessories: List.Item.Accessory[] = [];
          if (project.reusable)
            accessories.push({
              tag: { value: "Reusable", color: Color.Green },
            });
          if (project.flow_mode === "sequential")
            accessories.push({
              tag: { value: "Sequential", color: Color.Orange },
            });
          if (project.flow_mode === "area")
            accessories.push({ tag: { value: "Area", color: Color.Purple } });
          if (project.status === "maintenance")
            accessories.push({
              tag: { value: "Maintenance", color: Color.SecondaryText },
            });
          if (project.billable)
            accessories.push({
              icon: { source: Icon.BankNote, tintColor: Color.Green },
              tooltip: "Billable",
            });
          accessories.push({ text: `${count} open` });

          return (
            <List.Item
              key={project.id}
              title={safeText(project.name)}
              subtitle={parent ? `in ${safeText(parent.name)}` : undefined}
              icon={getProjectIcon(project)}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Project">
                    <Action.Push
                      title="Open Project Tasks"
                      icon={Icon.List}
                      target={
                        <ProjectTasksScreen
                          project={project}
                          partitioner={partitioner!}
                          onRefresh={async () => {
                            await revalidate();
                          }}
                        />
                      }
                    />
                    {project.reusable && (
                      <Action.Push
                        title="Quick Add Reusable Items"
                        icon={Icon.Cart}
                        shortcut={commandShortcut("a", "shift")}
                        target={
                          <QuickAddReusableForm
                            project={project}
                            onAdded={async () => {
                              await revalidate();
                            }}
                          />
                        }
                      />
                    )}
                    <Action.Push
                      title="View Project Note"
                      icon={Icon.Document}
                      target={
                        <Detail
                          navigationTitle={`Note · ${safeText(project.name)}`}
                          markdown={`# ${safeText(project.name)}\n\n${safeText(project.description, "*No project note yet.*")}`}
                          actions={
                            <ActionPanel>
                              <Action.Push
                                title="Edit Project Note"
                                icon={Icon.Pencil}
                                target={
                                  <EditProjectNoteForm
                                    project={project}
                                    onSaved={async () => {
                                      await revalidate();
                                    }}
                                  />
                                }
                              />
                            </ActionPanel>
                          }
                        />
                      }
                    />
                    <Action.Push
                      title="Edit Project Note"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={
                        <EditProjectNoteForm
                          project={project}
                          onSaved={async () => {
                            await revalidate();
                          }}
                        />
                      }
                    />
                    <Action.Push
                      title="Create Section"
                      icon={Icon.NewFolder}
                      target={
                        <CreateSectionForm
                          project={project}
                          onCreated={async () => {
                            await revalidate();
                          }}
                        />
                      }
                    />
                    <Action.Push
                      title="Create Project"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={
                        <CreateProjectForm
                          workspace={wsState.activeWorkspace}
                          wsProjects={wsProjects}
                          onCreated={async () => {
                            await revalidate();
                          }}
                        />
                      }
                    />
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Manage">
                    <Action
                      title={
                        project.archived
                          ? "Unarchive Project"
                          : "Archive Project"
                      }
                      icon={Icon.Box}
                      onAction={async () => {
                        await getOpenTodoClient().updateProject(project.id, {
                          archived: !project.archived,
                        });
                        await showToast({
                          style: Toast.Style.Success,
                          title: project.archived
                            ? "Project unarchived"
                            : "Project archived",
                        });
                        await revalidate();
                      }}
                    />
                    <WorkspaceSwitcherAction
                      workspaces={workspaces}
                      selectedId={wsState.selectedId}
                      onSelect={wsState.setActiveWorkspace}
                    />
                    <Action.OpenInBrowser
                      title="Open in OpenTodo Web"
                      url={getProjectWebUrl(prefs.serverUrl, project.id)}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action
                      title="Move Project to Trash"
                      style={Action.Style.Destructive}
                      icon={Icon.Trash}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={async () => {
                        if (
                          await confirmAlert({
                            title: `Move "${safeText(project.name)}" to Trash?`,
                            primaryAction: {
                              title: "Move to Trash",
                              style: Alert.ActionStyle.Destructive,
                            },
                          })
                        ) {
                          await getOpenTodoClient().deleteProject(project.id);
                          await showToast({
                            style: Toast.Style.Success,
                            title: "Project moved to Trash",
                          });
                          await revalidate();
                        }
                      }}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => revalidate()}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
