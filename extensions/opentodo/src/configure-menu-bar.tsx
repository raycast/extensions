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
import { useMemo, useState } from "react";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import {
  triggerMenuBarRefresh,
  useMenuBarConfig,
} from "./hooks/useMenuBarConfig";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { safeText } from "./lib/e2ee";
import {
  addMenuBarSection,
  getDefaultMenuBarConfig,
  isCountableSection,
  MenuBarConfig,
  MenuBarSectionConfig,
  moveMenuBarSection,
  removeMenuBarSection,
  setMenuBarCountSection,
  setMenuBarSectionLimit,
  toggleMenuBarSection,
} from "./lib/menu-bar-config";
import { commandShortcut, getProjectIcon, resolveColor } from "./lib/ui";

function getSectionIcon(section: MenuBarSectionConfig) {
  const tintColor = section.enabled ? Color.Green : Color.SecondaryText;
  switch (section.type) {
    case "running-timer":
      return { source: Icon.Clock, tintColor };
    case "focused-task":
      return { source: Icon.Star, tintColor };
    case "today":
      return { source: Icon.Calendar, tintColor };
    case "inbox":
      return { source: Icon.Tray, tintColor };
    case "upcoming":
      return { source: Icon.Calendar, tintColor };
    case "anytime":
      return { source: Icon.Layers, tintColor };
    case "someday":
      return { source: Icon.Moon, tintColor };
    case "sectors":
      return { source: Icon.Stopwatch, tintColor };
    case "habits":
      return { source: Icon.Repeat, tintColor };
    case "project":
      return { source: Icon.Folder, tintColor };
    case "label":
      return { source: Icon.Tag, tintColor };
    case "saved-view":
      return { source: Icon.Filter, tintColor };
    case "custom-filter":
      return { source: Icon.MagnifyingGlass, tintColor };
    case "workspace-switcher":
      return { source: Icon.Switch, tintColor };
    case "quick-commands":
      return { source: Icon.AppWindowList, tintColor };
  }
}

function AddCustomFilterForm({
  onAdd,
}: {
  onAdd: (title: string, query: string, limit: number) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("p1 & !blocked");
  const [limit, setLimit] = useState("10");

  async function handleSubmit() {
    if (!title.trim() || !query.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Title and filter query are required",
      });
      return;
    }
    await onAdd(title.trim(), query.trim(), Number(limit) || 10);
    pop();
  }

  return (
    <Form
      navigationTitle="Add Custom Filter Section"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add to Menu Bar"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Section Title"
        placeholder="e.g. Deep Work P1, Quick Wins"
        value={title}
        onChange={setTitle}
        autoFocus
      />
      <Form.TextField
        id="query"
        title="OpenTodo Filter Query"
        placeholder="e.g. (p1 | p2) & energy: deep & available"
        value={query}
        onChange={setQuery}
      />
      <Form.TextField
        id="limit"
        title="Max Items to Show"
        placeholder="e.g. 10 (1–30)"
        value={limit}
        onChange={setLimit}
      />
      <Form.Description text="OpenTodo evaluates the filter in the selected workspace. Try p1 & available or overdue | @urgent." />
    </Form>
  );
}

function EditSectionLimitForm({
  section,
  onSave,
}: {
  section: MenuBarSectionConfig;
  onSave: (limit: number) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [limit, setLimit] = useState(String(section.limit ?? 10));

  async function handleSubmit() {
    const num = Number(limit);
    if (!Number.isFinite(num) || num < 1 || num > 30) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter a number between 1 and 30",
      });
      return;
    }
    await onSave(num);
    pop();
  }

  return (
    <Form
      navigationTitle={`Max Items · ${safeText(section.title)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Limit"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="limit"
        title="Maximum Items (1–30)"
        placeholder="e.g. 10"
        value={limit}
        onChange={setLimit}
        autoFocus
      />
    </Form>
  );
}

function AddSectionPicker({
  existingIds,
  onAddSection,
}: {
  existingIds: Set<string>;
  onAddSection: (
    section: Omit<MenuBarSectionConfig, "enabled">,
  ) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const { data, isLoading, partitioner, error, revalidate } = useOpenTodoData();
  const workspaces = data?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: true });

  const wsNameById = useMemo(
    () => new Map(workspaces.map((w) => [w.id, safeText(w.name)])),
    [workspaces],
  );

  const projects = useMemo(() => {
    if (!data || !partitioner) return [];
    return data.projects
      .filter((p) => !p.deleted_at && !p.archived)
      .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name)));
  }, [data, partitioner]);

  const savedViews = useMemo(() => {
    if (!data) return [];
    return data.views
      .filter((v) => !v.deleted_at && v.kind !== "dashboard")
      .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name)));
  }, [data]);

  const labels = useMemo(() => {
    if (!data) return [];
    return data.labels
      .filter((l) => !l.deleted_at)
      .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name)));
  }, [data]);

  if (error && !data) {
    return (
      <List
        isLoading={isLoading}
        searchBarPlaceholder="Search projects, saved views and labels…"
      >
        <OpenTodoErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  async function pick(section: Omit<MenuBarSectionConfig, "enabled">) {
    await onAddSection(section);
    pop();
  }

  return (
    <List
      isLoading={isLoading || !wsState.isLoaded}
      navigationTitle="Add List or View to Menu Bar"
      searchBarPlaceholder="Search projects, saved views, labels, or add a custom filter…"
    >
      <List.Section title="Custom Filter Query">
        <List.Item
          title="Add Custom OpenTodo Filter Query…"
          subtitle="e.g. p1 & !blocked, energy: deep, overdue | @urgent"
          icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Purple }}
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Custom Filter Section"
                icon={Icon.Plus}
                target={
                  <AddCustomFilterForm
                    onAdd={async (title, query, limit) => {
                      await pick({
                        id: `custom_${Date.now()}`,
                        type: "custom-filter",
                        title,
                        query,
                        limit,
                      });
                    }}
                  />
                }
              />
            </ActionPanel>
          }
        />
      </List.Section>

      {savedViews.length > 0 && (
        <List.Section title="Saved Views">
          {savedViews.map((sv) => {
            const id = `view_${sv.id}`;
            const wsId = partitioner?.getViewWorkspaceId(sv);
            const wsName = wsId ? wsNameById.get(wsId) : undefined;
            return (
              <List.Item
                key={sv.id}
                title={safeText(sv.name)}
                subtitle={sv.query ? safeText(sv.query) : undefined}
                icon={{
                  source: Icon.Filter,
                  tintColor: resolveColor(sv.color, Color.Purple),
                }}
                accessories={[
                  ...(existingIds.has(id)
                    ? [{ tag: { value: "Added", color: Color.Green } }]
                    : []),
                  ...(wsName ? [{ tag: wsName }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Add Saved View to Menu Bar"
                      icon={Icon.Plus}
                      onAction={() =>
                        pick({
                          id,
                          type: "saved-view",
                          title: safeText(sv.name),
                          targetId: sv.id,
                          workspaceId: wsId,
                          limit: 10,
                        })
                      }
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      {projects.length > 0 && (
        <List.Section title="Projects & Reusable Lists">
          {projects.map((project) => {
            const id = `project_${project.id}`;
            const wsId = partitioner?.getProjectWorkspaceId(project);
            const wsName = wsId ? wsNameById.get(wsId) : undefined;
            return (
              <List.Item
                key={project.id}
                title={safeText(project.name)}
                subtitle={project.reusable ? "Reusable List" : undefined}
                icon={getProjectIcon(project)}
                accessories={[
                  ...(existingIds.has(id)
                    ? [{ tag: { value: "Added", color: Color.Green } }]
                    : []),
                  ...(wsName ? [{ tag: wsName }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Add Project to Menu Bar"
                      icon={Icon.Plus}
                      onAction={() =>
                        pick({
                          id,
                          type: "project",
                          title: safeText(project.name),
                          targetId: project.id,
                          workspaceId: wsId,
                          limit: 10,
                        })
                      }
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      {labels.length > 0 && (
        <List.Section
          title={`Labels${wsState.activeWorkspace ? ` · ${safeText(wsState.activeWorkspace.name)}` : ""}`}
        >
          {labels.map((label) => {
            const id = `label_${label.id}`;
            const wsId = partitioner?.getLabelWorkspaceId(label);
            const wsName = wsId ? wsNameById.get(wsId) : undefined;
            return (
              <List.Item
                key={label.id}
                title={`@${safeText(label.name)}`}
                icon={{
                  source: Icon.Tag,
                  tintColor: resolveColor(label.color, Color.Blue),
                }}
                accessories={[
                  ...(existingIds.has(id)
                    ? [{ tag: { value: "Added", color: Color.Green } }]
                    : []),
                  ...(wsName ? [{ tag: wsName }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Add Label to Menu Bar"
                      icon={Icon.Plus}
                      onAction={() =>
                        pick({
                          id,
                          type: "label",
                          title: `@${safeText(label.name)}`,
                          targetId: label.id,
                          workspaceId: wsId,
                          limit: 10,
                        })
                      }
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

export default function ConfigureMenuBarCommand() {
  const { config, updateConfig, isLoading } = useMenuBarConfig();

  async function applyConfig(next: MenuBarConfig, toastTitle?: string) {
    await updateConfig(next);
    triggerMenuBarRefresh();
    if (toastTitle) {
      await showToast({ style: Toast.Style.Success, title: toastTitle });
    }
  }

  const existingIds = useMemo(
    () => new Set(config.sections.map((s) => s.id)),
    [config.sections],
  );
  const enabledCount = config.sections.filter((s) => s.enabled).length;

  if (process.platform !== "darwin") {
    return (
      <List searchBarPlaceholder="Search menu bar sections…">
        <List.EmptyView title="The OpenTodo menu bar is available on macOS" />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search menu bar sections…"
    >
      <List.Section
        title="Menu Bar Layout (Top to Bottom)"
        subtitle={`${enabledCount} of ${config.sections.length} visible`}
      >
        {config.sections.map((section, idx) => {
          const isCountSource = config.countSectionId === section.id;
          const canCount = isCountableSection(section);
          const isFirst = idx === 0;
          const isLast = idx === config.sections.length - 1;

          const subtitleParts: string[] = [];
          if (section.type === "custom-filter" && section.query)
            subtitleParts.push(safeText(section.query));
          else if (!section.builtin)
            subtitleParts.push(section.type.replace("-", " "));
          if (section.limit) subtitleParts.push(`max ${section.limit}`);

          return (
            <List.Item
              key={section.id}
              title={safeText(section.title)}
              subtitle={subtitleParts.join(" · ") || undefined}
              icon={getSectionIcon(section)}
              accessories={[
                ...(isCountSource
                  ? [
                      {
                        tag: { value: "Title Count", color: Color.Purple },
                        icon: Icon.Gauge,
                      },
                    ]
                  : []),
                {
                  tag: {
                    value: section.enabled ? "Visible" : "Hidden",
                    color: section.enabled ? Color.Green : Color.SecondaryText,
                  },
                },
                { text: `#${idx + 1}` },
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Section Visibility & Order">
                    <Action
                      title={section.enabled ? "Hide Section" : "Show Section"}
                      icon={section.enabled ? Icon.EyeDisabled : Icon.Eye}
                      onAction={() =>
                        applyConfig(
                          toggleMenuBarSection(config, section.id),
                          `${safeText(section.title)}: ${section.enabled ? "Hidden" : "Visible"}`,
                        )
                      }
                    />
                    {!isFirst && (
                      <Action
                        title="Move Section up"
                        icon={Icon.ArrowUp}
                        shortcut={Keyboard.Shortcut.Common.MoveUp}
                        onAction={() =>
                          applyConfig(
                            moveMenuBarSection(config, section.id, "up"),
                          )
                        }
                      />
                    )}
                    {!isLast && (
                      <Action
                        title="Move Section Down"
                        icon={Icon.ArrowDown}
                        shortcut={Keyboard.Shortcut.Common.MoveDown}
                        onAction={() =>
                          applyConfig(
                            moveMenuBarSection(config, section.id, "down"),
                          )
                        }
                      />
                    )}
                    {canCount && (
                      <Action
                        title={
                          isCountSource
                            ? "Clear Menu Bar Title Source (Auto)"
                            : "Use for Menu Bar Title / Count"
                        }
                        icon={Icon.Gauge}
                        shortcut={commandShortcut("t")}
                        onAction={() =>
                          applyConfig(
                            setMenuBarCountSection(
                              config,
                              isCountSource ? null : section.id,
                            ),
                            isCountSource
                              ? "Title count: Auto"
                              : `Title count: ${safeText(section.title)}`,
                          )
                        }
                      />
                    )}
                    {canCount && (
                      <Action.Push
                        title="Set Max Items Limit"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={
                          <EditSectionLimitForm
                            section={section}
                            onSave={async (limit) => {
                              await applyConfig(
                                setMenuBarSectionLimit(
                                  config,
                                  section.id,
                                  limit,
                                ),
                                `${safeText(section.title)}: max ${limit} items`,
                              );
                            }}
                          />
                        }
                      />
                    )}
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Add & Manage">
                    <Action.Push
                      title="Add Project, Saved View, Label or Filter"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={
                        <AddSectionPicker
                          existingIds={existingIds}
                          onAddSection={async (newSec) => {
                            await applyConfig(
                              addMenuBarSection(config, newSec),
                              `Added "${safeText(newSec.title)}" to Menu Bar`,
                            );
                          }}
                        />
                      }
                    />
                    {!section.builtin && (
                      <Action
                        title="Remove Section"
                        style={Action.Style.Destructive}
                        icon={Icon.Trash}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() =>
                          applyConfig(
                            removeMenuBarSection(config, section.id),
                            `Removed "${safeText(section.title)}"`,
                          )
                        }
                      />
                    )}
                    <Action
                      title="Reset Menu Bar Layout to Defaults"
                      style={Action.Style.Destructive}
                      icon={Icon.ArrowCounterClockwise}
                      onAction={async () => {
                        if (
                          await confirmAlert({
                            title: "Reset Menu Bar Sections?",
                            message:
                              "Restores default section order, visibility, and removes custom sections.",
                            primaryAction: {
                              title: "Reset",
                              style: Alert.ActionStyle.Destructive,
                            },
                          })
                        ) {
                          await applyConfig(
                            getDefaultMenuBarConfig(),
                            "Menu Bar layout reset",
                          );
                        }
                      }}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
