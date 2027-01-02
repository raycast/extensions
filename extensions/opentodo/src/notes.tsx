import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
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
  Label,
  Note,
  NoteCreateInput,
  Project,
  Workspace,
} from "./api/types";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import { WorkspaceFeatureDisabledView } from "./components/WorkspaceFeatureDisabledView";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useWorkspaceSelection } from "./hooks/useWorkspace";
import { fetchWorkspaceMetadata } from "./hooks/useWorkspaceMetadata";
import { formatRelativeTimestamp, getLocalToday } from "./lib/dates";
import {
  changedText,
  isEncryptedValue,
  requireWritableText,
  safeText,
} from "./lib/e2ee";
import {
  captureNote,
  expandNoteTemplate,
  extractNoteLinks,
  findBacklinksForNote,
  renderNoteMarkdownForPreview,
} from "./lib/notes";
import {
  commandShortcut,
  confirmDailyCreation,
  shortcutLabels,
  resolveColor,
} from "./lib/ui";
import { getDailyNoteWebUrl, getNoteWebUrl } from "./lib/urls";
import {
  getWriteWorkspaceId,
  isWorkspaceFeatureEnabled,
  resolveCommandWorkspace,
} from "./lib/workspaces";

function NoteForm({
  mode,
  note,
  workspace,
  wsProjects,
  wsLabels,
  templates,
  onSaved,
}: {
  mode: "create" | "edit";
  note?: Note;
  workspace: Workspace | undefined;
  wsProjects: Project[];
  wsLabels: Label[];
  templates: Note[];
  onSaved: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const titleLocked = isEncryptedValue(note?.title);
  const descriptionLocked = isEncryptedValue(note?.description);
  const [title, setTitle] = useState(titleLocked ? "" : (note?.title ?? ""));
  const [description, setDescription] = useState(
    descriptionLocked ? "" : (note?.description ?? ""),
  );
  const [projectId, setProjectId] = useState(note?.project_id ?? "");
  const [selectedLabels, setSelectedLabels] = useState<string[]>(
    note?.labels ?? [],
  );
  const [isTemplate, setIsTemplate] = useState(Boolean(note?.template));
  const [selectedTemplateId, setSelectedTemplateId] = useState("");

  function applyTemplate(tplId: string) {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const targetTitle = title.trim() || safeText(tpl.title);
    if (!title.trim()) setTitle(targetTitle);
    setDescription(expandNoteTemplate(safeText(tpl.description), targetTitle));
  }

  async function handleSubmit() {
    if (
      !titleLocked &&
      !title.trim() &&
      (mode === "create" || note?.title?.trim())
    ) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Note title is required",
      });
      return;
    }
    const client = getOpenTodoClient();
    const writeWsId = getWriteWorkspaceId(workspace, {
      isScopedToken: client.isWorkspaceScopedToken,
    });

    try {
      if (mode === "create") {
        const payload: NoteCreateInput = {
          title: title.trim(),
          ...(description ? { description } : {}),
          ...(projectId
            ? { project_id: projectId }
            : writeWsId
              ? { workspace_id: writeWsId }
              : {}),
          ...(selectedLabels.length > 0 ? { labels: selectedLabels } : {}),
          ...(isTemplate ? { template: true } : {}),
        };
        requireWritableText(await client.getMe());
        await client.createNote(payload);
        await showToast({
          style: Toast.Style.Success,
          title: "Note Created",
          message: safeText(workspace?.name),
        });
      } else if (note) {
        const text = changedText(note, title, description);
        if (text.title !== undefined || text.description !== undefined) {
          requireWritableText(await client.getMe());
        }
        await client.updateNote(
          note.id,
          {
            ...text,
            ...(projectId !== (note.project_id ?? "")
              ? {
                  project_id: projectId || null,
                  workspace_id: projectId ? null : (writeWsId ?? null),
                }
              : {}),
            labels: selectedLabels,
            template: isTemplate,
          },
          {
            ifMatch:
              text.description !== undefined
                ? requireBodyVersion(note.body_version)
                : undefined,
          },
        );
        await showToast({ style: Toast.Style.Success, title: "Note Updated" });
      }
      await onSaved();
      pop();
    } catch (err) {
      await showFailureToast(err, {
        title:
          mode === "create" ? "Failed to create note" : "Failed to update note",
      });
    }
  }

  return (
    <Form
      navigationTitle={mode === "create" ? "Create Note" : "Edit Note"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "create" ? "Save Note" : "Update Note"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      {mode === "create" && templates.length > 0 && (
        <Form.Dropdown
          id="templatePicker"
          title="Apply Template"
          value={selectedTemplateId}
          onChange={applyTemplate}
        >
          <Form.Dropdown.Item value="" title="Blank Note" />
          {templates.map((tpl) => (
            <Form.Dropdown.Item
              key={tpl.id}
              value={tpl.id}
              title={safeText(tpl.title, "Untitled Note")}
            />
          ))}
        </Form.Dropdown>
      )}
      {titleLocked ? (
        <Form.Description text="Title is encrypted. Edit it in OpenTodo." />
      ) : (
        <Form.TextField
          id="title"
          title="Title"
          placeholder="Note title…"
          value={title}
          onChange={setTitle}
          autoFocus
        />
      )}
      {descriptionLocked ? (
        <Form.Description text="Body is encrypted. Edit it in OpenTodo." />
      ) : (
        <Form.TextArea
          id="description"
          title="Markdown Body"
          placeholder="Write Markdown notes, checklists, or [Link](?note=...)…"
          value={description}
          onChange={setDescription}
        />
      )}
      <Form.Dropdown
        id="project"
        title="Project"
        value={projectId}
        onChange={setProjectId}
      >
        <Form.Dropdown.Item value="" title="Personal / Unfiled" />
        {wsProjects.map((p) => (
          <Form.Dropdown.Item
            key={p.id}
            value={p.id}
            title={safeText(p.name)}
          />
        ))}
      </Form.Dropdown>
      <Form.TagPicker
        id="labels"
        title="Labels"
        value={selectedLabels}
        onChange={setSelectedLabels}
      >
        {wsLabels.map((l) => (
          <Form.TagPicker.Item
            key={l.id}
            value={l.id}
            title={safeText(l.name)}
          />
        ))}
      </Form.TagPicker>
      <Form.Checkbox
        id="template"
        label="Mark as reusable Note Template"
        value={isTemplate}
        onChange={setIsTemplate}
      />
    </Form>
  );
}

function AppendNoteForm({
  note,
  onAppended,
}: {
  note: Note;
  onAppended: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [text, setText] = useState("");

  async function handleSubmit() {
    if (!text.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter text to append",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      requireWritableText(await client.getMe(), note.description);
      await client.appendNote(note.id, text.trim());
      await showToast({
        style: Toast.Style.Success,
        title: `Appended to "${safeText(note.title, "Untitled Note")}"`,
      });
      await onAppended();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Append failed" });
    }
  }

  return (
    <Form
      navigationTitle={`Append · ${safeText(note.title, "Untitled Note")}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Append to Note"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Text to Append"
        placeholder="Safe concurrent append (never overwrites edits on other devices)…"
        value={text}
        onChange={setText}
        autoFocus
      />
    </Form>
  );
}

export default function NotesCommand() {
  const { push } = useNavigation();
  const prefs = getExtensionPreferences();
  const [filter, setFilter] = useState<"all" | "daily" | "templates" | "trash">(
    "all",
  );
  const workspace = useWorkspaceSelection();
  const { data, isLoading, error, revalidate, optimisticMutate, partitioner } =
    useOpenTodoData({
      includeDeleted: filter === "trash",
      workspace: workspace.selection,
    });
  const workspaces = data?.workspaces ?? [];
  const wsState = workspace.resolve(workspaces);
  const today = getLocalToday();

  const activeWs = wsState.isLoaded ? wsState.activeWorkspace : undefined;
  const activeWsId = activeWs?.id ?? "";
  const notesEnabled = isWorkspaceFeatureEnabled(activeWs, "notes");

  const allWsProjects = useMemo(() => {
    if (!data || !partitioner) return [];
    return partitioner.filterProjects(data.projects, activeWsId);
  }, [data, partitioner, activeWsId]);
  const wsProjects = useMemo(
    () => allWsProjects.filter((p) => !p.deleted_at && !p.archived),
    [allWsProjects],
  );

  const wsLabels = useMemo(() => {
    if (!data || !partitioner) return [];
    return partitioner
      .filterLabels(data.labels, activeWsId)
      .filter((l) => !l.deleted_at);
  }, [data, partitioner, activeWsId]);

  const allWsNotes = useMemo(() => {
    if (!data || !partitioner) return [];
    return partitioner.filterNotes(data.notes, activeWsId);
  }, [data, partitioner, activeWsId]);

  const templates = useMemo(
    () =>
      allWsNotes.filter(
        (n) =>
          !n.deleted_at &&
          n.template &&
          !isEncryptedValue(n.title) &&
          !isEncryptedValue(n.description),
      ),
    [allWsNotes],
  );

  const todayDailyNote = useMemo(
    () => allWsNotes.find((n) => !n.deleted_at && n.day === today),
    [allWsNotes, today],
  );

  const visibleNotes = useMemo(() => {
    return allWsNotes
      .filter((n) => {
        if (filter === "trash") return Boolean(n.deleted_at);
        if (n.deleted_at) return false;
        if (filter === "daily") return Boolean(n.day);
        if (filter === "templates") return Boolean(n.template);
        return true;
      })
      .sort(
        (a, b) =>
          (b.updated_at ?? b.created_at ?? 0) -
          (a.updated_at ?? a.created_at ?? 0),
      );
  }, [allWsNotes, filter]);

  const refreshAll = async () => {
    await revalidate();
  };

  function editNoteForm(note: Note) {
    return (
      <NoteForm
        mode="edit"
        note={note}
        workspace={activeWs}
        wsProjects={wsProjects}
        wsLabels={wsLabels}
        templates={templates}
        onSaved={refreshAll}
      />
    );
  }

  async function openDailyNote() {
    try {
      if (!activeWs || !wsState.isLoaded)
        throw new Error("Wait for your workspace to load and try again.");
      const client = getOpenTodoClient();
      const meta = await fetchWorkspaceMetadata(client.scope);
      const target = resolveCommandWorkspace(
        meta.workspaces,
        workspace.selection,
      );
      if (target.id !== activeWs.id)
        throw new Error(
          "The current workspace changed. Refresh and try again.",
        );
      const result = await captureNote(client, meta, target, {
        day: getLocalToday(),
        title: "",
        confirmDailyCreation,
      });
      if (!result) return;
      push(editNoteForm(result.note));
      void revalidate();
    } catch (error) {
      await showFailureToast(error, {
        title: "Could not open today's daily note",
      });
    }
  }

  const dailyNoteAction = todayDailyNote ? (
    <Action.Push
      title={`Edit Today's Daily Note (${today})`}
      icon={Icon.Calendar}
      shortcut={commandShortcut("d")}
      target={editNoteForm(todayDailyNote)}
    />
  ) : (
    <Action
      title={`Open Today's Daily Note (${today})`}
      icon={Icon.Calendar}
      shortcut={commandShortcut("d")}
      onAction={openDailyNote}
    />
  );

  const createNoteAction = (
    <Action.Push
      title="Create Note"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <NoteForm
          mode="create"
          workspace={activeWs}
          wsProjects={wsProjects}
          wsLabels={wsLabels}
          templates={templates}
          onSaved={refreshAll}
        />
      }
    />
  );

  return (
    <List
      isLoading={isLoading || !wsState.isLoaded}
      searchBarPlaceholder={`Search standalone notes, daily notes & templates… (${shortcutLabels.switchWorkspace} switch workspace)`}
      isShowingDetail={notesEnabled && visibleNotes.length > 0}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Notes"
          value={filter}
          onChange={(v) => setFilter(v as typeof filter)}
        >
          <List.Dropdown.Item
            title="All Notes"
            value="all"
            icon={Icon.Document}
          />
          <List.Dropdown.Item
            title="Daily Notes"
            value="daily"
            icon={Icon.Calendar}
          />
          <List.Dropdown.Item
            title="Note Templates"
            value="templates"
            icon={Icon.CopyClipboard}
          />
          <List.Dropdown.Item title="Trash" value="trash" icon={Icon.Trash} />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <OpenTodoErrorView
          error={error}
          title="Could not load notes"
          onRetry={refreshAll}
        />
      ) : !wsState.isLoaded || !data ? null : activeWs && !notesEnabled ? (
        <WorkspaceFeatureDisabledView
          workspace={activeWs}
          workspaces={workspaces}
          feature="notes"
          onSelectWorkspace={wsState.setActiveWorkspace}
          onFeatureEnabled={refreshAll}
        />
      ) : visibleNotes.length === 0 ? (
        <List.EmptyView
          icon={Icon.Document}
          title={
            filter === "trash"
              ? "Notes trash is empty"
              : "No notes in this workspace yet"
          }
          description={`Press ${shortcutLabels.create} to create a note, ${shortcutLabels.dailyNote} for Today's Daily Note, or ${shortcutLabels.switchWorkspace} to switch workspace.`}
          actions={
            <ActionPanel>
              {createNoteAction}
              {dailyNoteAction}
              <WorkspaceSwitcherAction
                workspaces={workspaces}
                selectedId={wsState.selectedId}
                onSelect={wsState.setActiveWorkspace}
              />
              <Action.OpenInBrowser
                title="Open Today's Daily Note in OpenTodo"
                url={getDailyNoteWebUrl(prefs.serverUrl, today)}
              />
            </ActionPanel>
          }
        />
      ) : (
        visibleNotes.map((note) => {
          const project = note.project_id
            ? allWsProjects.find((p) => p.id === note.project_id)
            : undefined;
          const noteLabels = (note.labels ?? [])
            .map((id) => wsLabels.find((l) => l.id === id))
            .filter((l): l is Label => Boolean(l));
          const outgoingLinks = extractNoteLinks(note.description);
          const backlinks = findBacklinksForNote(
            note.id,
            allWsNotes,
            data?.tasks ?? [],
            allWsProjects,
          );

          const previewMd = renderNoteMarkdownForPreview(note);
          const backlinkSection =
            backlinks.length > 0
              ? `\n\n---\n### Linked References (${backlinks.length})\n${backlinks.map((b) => `- **${b.sourceKind}**: ${b.sourceTitle}`).join("\n")}`
              : "";

          return (
            <List.Item
              key={note.id}
              title={safeText(note.title, "Untitled Note")}
              subtitle={note.day ? note.day : undefined}
              icon={
                note.day
                  ? { source: Icon.Calendar, tintColor: Color.Green }
                  : note.template
                    ? { source: Icon.CopyClipboard, tintColor: Color.Purple }
                    : { source: Icon.Document, tintColor: Color.Blue }
              }
              accessories={[
                ...(note.template
                  ? [{ tag: { value: "Template", color: Color.Purple } }]
                  : []),
                ...(project
                  ? [
                      {
                        tag: {
                          value: safeText(project.name),
                          color: resolveColor(project.color, Color.Blue),
                        },
                      },
                    ]
                  : []),
              ]}
              detail={
                <List.Item.Detail
                  markdown={`${previewMd}${backlinkSection}`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      {activeWs && (
                        <List.Item.Detail.Metadata.Label
                          title="Workspace"
                          text={safeText(activeWs.name)}
                        />
                      )}
                      <List.Item.Detail.Metadata.Label
                        title="Project"
                        text={
                          project
                            ? safeText(project.name)
                            : "Personal / Unfiled"
                        }
                      />
                      {note.day && (
                        <List.Item.Detail.Metadata.Label
                          title="Daily Note"
                          text={note.day}
                        />
                      )}
                      {note.updated_at && (
                        <List.Item.Detail.Metadata.Label
                          title="Updated"
                          text={formatRelativeTimestamp(note.updated_at)}
                        />
                      )}
                      {outgoingLinks.length > 0 && (
                        <List.Item.Detail.Metadata.Label
                          title="Outgoing Links"
                          text={String(outgoingLinks.length)}
                        />
                      )}
                      {backlinks.length > 0 && (
                        <List.Item.Detail.Metadata.Label
                          title="Backlinks"
                          text={String(backlinks.length)}
                        />
                      )}
                      {noteLabels.length > 0 && (
                        <List.Item.Detail.Metadata.TagList title="Labels">
                          {noteLabels.map((l) => (
                            <List.Item.Detail.Metadata.TagList.Item
                              key={l.id}
                              text={safeText(l.name)}
                              color={resolveColor(l.color, Color.Blue)}
                            />
                          ))}
                        </List.Item.Detail.Metadata.TagList>
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Note">
                    {note.deleted_at ? (
                      <Action
                        title="Restore Note"
                        icon={Icon.ArrowCounterClockwise}
                        onAction={async () => {
                          await optimisticMutate(
                            getOpenTodoClient().updateNote(note.id, {
                              deleted_at: null,
                            }),
                            (prev) => ({
                              ...prev,
                              notes: prev.notes.map((n) =>
                                n.id === note.id
                                  ? { ...n, deleted_at: null }
                                  : n,
                              ),
                            }),
                          );
                          await showToast({
                            style: Toast.Style.Success,
                            title: "Note restored",
                          });
                        }}
                      />
                    ) : (
                      <>
                        <Action.Push
                          title="Edit Note"
                          icon={Icon.Pencil}
                          shortcut={Keyboard.Shortcut.Common.Edit}
                          target={editNoteForm(note)}
                        />
                        <Action.Push
                          title="Append to Note"
                          icon={Icon.PlusCircle}
                          shortcut={commandShortcut("a", "shift")}
                          target={
                            <AppendNoteForm
                              note={note}
                              onAppended={refreshAll}
                            />
                          }
                        />
                        <Action
                          title="Convert Note to Task"
                          icon={Icon.CheckCircle}
                          onAction={async () => {
                            if (
                              await confirmAlert({
                                title: "Convert Note to Task?",
                                message: `"${safeText(note.title, "Untitled Note")}" will become a task and the original note will be moved to Trash.`,
                              })
                            ) {
                              try {
                                const task =
                                  await getOpenTodoClient().convertNoteToTask(
                                    note.id,
                                  );
                                await showToast({
                                  style: Toast.Style.Success,
                                  title: `Converted to task: ${safeText(task.title, "Untitled Task")}`,
                                });
                                await refreshAll();
                              } catch (err) {
                                await showFailureToast(err, {
                                  title: "Conversion failed",
                                });
                              }
                            }
                          }}
                        />
                      </>
                    )}
                    {createNoteAction}
                    {dailyNoteAction}
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Workspace & Open">
                    <WorkspaceSwitcherAction
                      workspaces={workspaces}
                      selectedId={wsState.selectedId}
                      onSelect={wsState.setActiveWorkspace}
                    />
                    <Action.OpenInBrowser
                      title="Open in OpenTodo Web"
                      url={getNoteWebUrl(prefs.serverUrl, note.id)}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action.CopyToClipboard
                      title="Copy Markdown"
                      content={renderNoteMarkdownForPreview(note)}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action
                      title={
                        note.deleted_at ? "Purge Permanently" : "Move to Trash"
                      }
                      style={Action.Style.Destructive}
                      icon={Icon.Trash}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={async () => {
                        if (note.deleted_at) {
                          if (
                            await confirmAlert({
                              title: "Permanently Purge Note?",
                              primaryAction: {
                                title: "Purge Forever",
                                style: Alert.ActionStyle.Destructive,
                              },
                            })
                          ) {
                            await optimisticMutate(
                              getOpenTodoClient().purgeNote(note.id),
                              (prev) => ({
                                ...prev,
                                notes: prev.notes.filter(
                                  (n) => n.id !== note.id,
                                ),
                              }),
                            );
                            await showToast({
                              style: Toast.Style.Success,
                              title: "Note purged",
                            });
                          }
                        } else {
                          const now = Date.now();
                          await optimisticMutate(
                            getOpenTodoClient().deleteNote(note.id),
                            (prev) => ({
                              ...prev,
                              notes: prev.notes.map((n) =>
                                n.id === note.id
                                  ? { ...n, deleted_at: now }
                                  : n,
                              ),
                            }),
                          );
                          await showToast({
                            style: Toast.Style.Success,
                            title: "Note moved to Trash",
                          });
                        }
                      }}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refreshAll}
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
