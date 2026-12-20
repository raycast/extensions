import { Action, ActionPanel, Icon, Keyboard, List, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { Container } from "./api";
import { hasApp, WEB_URL } from "./actions";
import TaskList from "./components/TaskList";
import { containerPath, containersById, loadContainers, loadProjectTodos, openContainers, Section } from "./data";

export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(loadContainers);
  const map = containersById(data);
  const active = openContainers(data);
  const areas = active.filter((c) => c.kind === "area");
  const groups: { title: string; items: Container[] }[] = [
    { title: "Projects", items: active.filter((c) => c.kind !== "area" && !topArea(c, map)) },
    ...areas.map((area) => ({
      title: area.name,
      items: [area, ...active.filter((c) => c.kind !== "area" && topArea(c, map)?.id === area.id)],
    })),
  ];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter projects and areas">
      {error && !data ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load your projects" description={error.message} />
      ) : (
        <List.EmptyView icon={Icon.Folder} title={active.length ? "Nothing matches" : "No projects yet"} />
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <List.Section key={group.title} title={group.title}>
            {group.items.map((c) => (
              <List.Item
                key={c.id}
                title={
                  c.kind === "subproject"
                    ? (containerPath(c.id, map) ?? c.name).split(" / ").slice(-2).join(" / ")
                    : c.name
                }
                icon={{
                  source: c.kind === "area" ? Icon.Box : c.list ? Icon.BulletPoints : Icon.Circle,
                  tintColor: c.colorHex ?? undefined,
                }}
                accessories={[{ text: c.kind === "area" ? "Area" : c.list ? "List" : undefined }]}
                actions={
                  <ActionPanel>
                    <Action.Push title="Show Tasks" icon={Icon.List} target={<ProjectTasks project={c} />} />
                    <Action
                      title="Open Project"
                      icon={Icon.AppWindow}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      onAction={() => openProject(c)}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))}
    </List>
  );
}

async function openProject(c: Container) {
  const id = encodeURIComponent(c.id);
  await open((await hasApp()) ? `inittasks://widget/container?id=${id}` : `${WEB_URL}/p/${id}`);
}

function topArea(c: Container, map: Map<string, Container>): Container | undefined {
  let current: Container | undefined = c;
  for (let i = 0; current && i < 5; i++) {
    if (current.kind === "area") return current;
    current = current.parentId ? map.get(current.parentId) : undefined;
  }
  return undefined;
}

function ProjectTasks({ project }: { project: Container }) {
  const { data, isLoading, revalidate, error } = useCachedPromise(
    async (id: string): Promise<Section[]> => {
      const todos = await loadProjectTodos(id);
      return [{ title: project.name, rows: todos.map((todo) => ({ key: todo.id, todo })) }];
    },
    [project.id],
  );
  return (
    <TaskList
      sections={data}
      isLoading={isLoading}
      revalidate={revalidate}
      error={error}
      searchBarPlaceholder={`Filter ${project.name}`}
      emptyTitle="No open tasks here"
      showDates
      showProjects={false}
    />
  );
}
