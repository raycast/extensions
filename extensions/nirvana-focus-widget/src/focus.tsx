import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { signIn, SIGN_IN_REQUIRED } from "./lib/auth";
import { Editor } from "./lib/editor";
import { sections, listIcons } from "./lib/lists";
import { defaults, label, type Config, type Tag } from "./lib/model";
import { readNirvana } from "./lib/nirvana";
import { revision, notifyChange } from "./lib/revision";
import { TaskList, type LaunchContext } from "./lib/task-list";

type Catalog = { areas?: Tag[]; contexts?: Tag[]; people?: Tag[] };
type Counts = { lists: { list: string; count: number }[] };

async function loadDirectory() {
  const marker = await revision();
  const [catalog, counts] = await Promise.allSettled([
    readNirvana<Catalog>("get_areas_contexts_people", {}),
    readNirvana<Counts>("get_task_counts", {}),
  ]);
  if (catalog.status === "rejected") throw catalog.reason;
  const totals = new Map<string, number>();
  if (counts.status === "fulfilled") {
    for (const row of counts.value.lists ?? []) {
      // The service counts projects and references in Trash. We show only restorable tasks.
      if (row.list !== "trash") totals.set(row.list, row.count);
    }
  }
  return { marker, catalog: catalog.value, totals };
}

function Directory() {
  const { data, error, isLoading, revalidate } = usePromise(loadDirectory, [], {
    onError: () => {
      /* Show a sign-in or retry row alongside the lists. */
    },
  });
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (isLoading) return;
    last.current = data?.marker ?? last.current;
    let active = true;
    const timer = setInterval(async () => {
      const next = await revision().catch(() => last.current);
      if (active && next !== last.current) {
        last.current = next;
        void revalidate();
      }
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [data, isLoading, revalidate]);

  const connect = async () => {
    try {
      await signIn();
      await notifyChange();
      await revalidate();
    } catch {
      await showFailureToast(new Error("Check your connection or use a personal token."), {
        title: "Could Not Sign In",
      });
    }
  };
  const settings = (
    <>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={async () => {
          await revalidate();
        }}
      />
      <Action title="Connection Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  );
  const actions = (config: Config, name: string) => (
    <ActionPanel>
      <Action.Push title={`Open ${name}`} icon={Icon.ArrowRight} target={<TaskList directory={config} />} />
      <Action.Push
        title="New Task"
        icon={Icon.Plus}
        shortcut={{ modifiers: ["cmd"], key: "n" }}
        target={
          <Editor
            config={{
              ...config,
              view: ["projects", "reference", "completed", "trash"].includes(config.view)
                ? "inbox"
                : config.view,
            }}
            onSaved={revalidate}
          />
        }
      />
      <Action.Push
        title="New Project"
        icon={Icon.Folder}
        target={<Editor config={{ ...config, view: "projects" }} onSaved={revalidate} />}
      />
      {settings}
    </ActionPanel>
  );
  const signInNeeded = error?.message === SIGN_IN_REQUIRED;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find a list, Area, context or person…">
      {error && (
        <List.Item
          title={signInNeeded ? "Sign in to Nirvana" : "Reload Lists"}
          icon={Icon.Person}
          subtitle={signInNeeded ? undefined : "Could not load counts and tags"}
          actions={
            <ActionPanel>
              {signInNeeded && <Action icon={Icon.Person} title="Sign in to Nirvana" onAction={connect} />}
              {settings}
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.views.map((view) => {
            const count = data?.totals.get(view);
            return (
              <List.Item
                key={view}
                id={view}
                title={label(view)}
                icon={listIcons[view]}
                keywords={aliases[view]}
                accessories={count === undefined ? [] : [{ text: String(count) }]}
                actions={actions(defaults(view), label(view))}
              />
            );
          })}
        </List.Section>
      ))}
      {(["areas", "contexts", "people"] as const).map((group) => {
        const tags = data?.catalog[group];
        if (!tags?.length) return null;
        return (
          <List.Section key={group} title={label(group)}>
            {tags.map(({ name }) => {
              const config = defaults("all");
              if (group === "areas") config.area = name;
              else {
                config.tag = name;
                config.tagKind = group === "people" ? "person" : "context";
              }
              const key = group + "-" + name;
              return (
                <List.Item
                  key={key}
                  id={key}
                  title={name}
                  icon={group === "areas" ? Icon.Folder : group === "people" ? Icon.Person : Icon.Tag}
                  actions={actions(config, name)}
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}

const aliases: Record<string, string[]> = {
  inbox: ["收件箱", "收集箱"],
  focus: ["today", "今天", "焦点"],
  next: ["anytime", "下一步"],
  waiting: ["等待"],
  scheduled: ["upcoming", "计划", "日程"],
  later: ["稍后"],
  someday: ["将来", "也许"],
  projects: ["项目"],
  reference: ["参考资料"],
  deadlines: ["截止"],
  overdue: ["逾期"],
  completed: ["logbook", "已完成"],
  trash: ["废纸篓", "回收站", "删除"],
  all: ["全部"],
  search: ["搜索"],
};

export default function Browse({ launchContext }: { launchContext?: LaunchContext }) {
  return launchContext?.slot ? <TaskList launchContext={launchContext} /> : <Directory />;
}
