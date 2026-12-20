import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openCommandPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { Task, twoDo } from "./2do";
import { loadMenuBar, MenuEntry, menuBarTitle, showIn2Do } from "./menu-bar";

const FOCUSES = [
  ["all", "All", Icon.Tray],
  ["starred", "Starred", Icon.Star],
  ["today", "Today", Icon.CircleProgress],
  ["scheduled", "Scheduled", Icon.Clock],
  ["done", "Done", Icon.CheckCircle],
] as const;

// Like Things' areas: each group shows this many, then a More submenu.
const SHOWN_PER_GROUP = 6;

const show = (command: string, args: object) => () =>
  showIn2Do(command, args).catch((e) => showFailureToast(e, { title: "Couldn't open 2Do" }));

export default function Command() {
  const { showNextTask } = getPreferenceValues<Preferences.MenuBarTasks>();
  const { data, isLoading, revalidate } = useCachedPromise(() => loadMenuBar());
  const tasks = data?.tasks;

  async function complete(task: Task) {
    try {
      await twoDo("complete_task", { task_id: task.task_id });
      await revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "2Do command failed" });
    }
  }

  const entryItem = (e: MenuEntry) => (
    <MenuBarExtra.Item key={e.key} title={menuBarTitle(e.title)} onAction={show(e.command, e.args)} />
  );

  return (
    <MenuBarExtra
      icon="icon.png"
      title={tasks?.length ? (showNextTask ? menuBarTitle(tasks[0].title) : String(tasks.length)) : undefined}
      tooltip={tasks ? `${tasks.length} on Today (Now)` : "2Do"}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title="Today">
        {data === null ? (
          <MenuBarExtra.Item title="2Do Isn't Running" />
        ) : tasks?.length === 0 ? (
          <MenuBarExtra.Item title="No Tasks" />
        ) : (
          tasks?.map((t) => (
            <MenuBarExtra.Submenu
              key={t.task_id}
              title={menuBarTitle(t.title)}
              icon={t.starred ? Icon.Star : Icon.Circle}
            >
              {/* Projects and checklists complete their open items, which View Tasks confirms first. */}
              {t.task_type === "normal" && (
                <MenuBarExtra.Item title="Complete Task" icon={Icon.CheckCircle} onAction={() => complete(t)} />
              )}
              <MenuBarExtra.Item
                title="Open in 2Do"
                icon={Icon.AppWindow}
                onAction={() => twoDo("open_task", { task_id: t.task_id }).catch((e) => showFailureToast(e))}
              />
            </MenuBarExtra.Submenu>
          ))
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {data?.inbox && (
          <MenuBarExtra.Item
            title={data.inbox.title}
            icon={Icon.Envelope}
            onAction={show("select_list", { list_id: data.inbox.list_id })}
          />
        )}
        {FOCUSES.map(([focus, title, icon]) => (
          <MenuBarExtra.Item key={focus} title={title} icon={icon} onAction={show("select_focus", { focus })} />
        ))}
      </MenuBarExtra.Section>
      {data?.groups.map((g) => (
        <MenuBarExtra.Section key={g.title} title={g.title}>
          {g.entries.slice(0, SHOWN_PER_GROUP).map(entryItem)}
          {g.entries.length > SHOWN_PER_GROUP && (
            <MenuBarExtra.Submenu title="More" icon={Icon.Ellipsis}>
              {g.entries.slice(SHOWN_PER_GROUP).map(entryItem)}
            </MenuBarExtra.Submenu>
          )}
        </MenuBarExtra.Section>
      ))}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Add Task"
          icon={Icon.Plus}
          onAction={() => launchCommand({ name: "add-task", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Configure Command" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
