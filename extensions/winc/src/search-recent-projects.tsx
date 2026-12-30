import {
  Action,
  ActionPanel,
  closeMainWindow,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  open,
  PopToRootType,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { readGitStatus, type GitStatus } from "./git";
import { gitAccessories } from "./git-accessories";
import { ProjectAliasForm } from "./project-alias";
import { projectLabel, readRecentProjects } from "./projects";

type Aliases = Record<string, string>;

function useGitStatuses(projects?: string[]) {
  const [statuses, setStatuses] = useState<Record<string, GitStatus>>({});

  useEffect(() => {
    if (!projects) return;
    const controller = new AbortController();
    const queue = projects.values();
    async function worker() {
      for (const path of queue) {
        if (controller.signal.aborted) return;
        const status = await readGitStatus(path, controller.signal);
        if (status && !controller.signal.aborted) {
          setStatuses((current) => ({ ...current, [path]: status }));
        }
      }
    }

    // Bound the number of simultaneous Git processes even for long project histories.
    for (let i = 0; i < Math.min(4, projects.length); i++) void worker();
    return () => controller.abort();
  }, [projects]);

  return statuses;
}

async function openProject(path: string) {
  try {
    await open(path, "com.deeix.winc");
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Project in Winc" });
    return;
  }
  await closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Immediate });
}

async function loadProjects() {
  const savedAliases = LocalStorage.allItems<Aliases>().catch((error: unknown) => {
    void showFailureToast(error, { title: "Could Not Load Aliases" });
    return {};
  });
  const [projects, aliases] = await Promise.all([readRecentProjects(), savedAliases]);
  return { projects, aliases };
}

export default function SearchRecentProjects() {
  const [aliases, setAliases] = useState<Aliases>({});
  const { data, error, isLoading, revalidate } = usePromise(loadProjects, [], {
    onData: (result) => setAliases(result.aliases),
    onError: () => {
      // Show the error and retry action inline, without a duplicate toast.
    },
  });
  const projects = data?.projects;
  const statuses = useGitStatuses(projects);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by alias, project name, or path…">
      {isLoading ? null : error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Recent Projects"
          description={
            error instanceof SyntaxError ? "Winc’s state.json contains invalid JSON. Try again later." : error.message
          }
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={async () => {
                  await revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      ) : projects?.length === 0 ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Recent Projects"
          description="Open a local folder in Winc, then run this command again."
        />
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="No Matching Projects" />
      )}
      <List.Section title="Recent Projects">
        {projects?.map((path) => (
          <List.Item
            key={path}
            id={path}
            icon={Icon.Folder}
            {...projectLabel(path, aliases[path])}
            accessories={gitAccessories(statuses[path])}
            actions={
              <ActionPanel>
                <Action title="Open in Winc" icon="winc.png" onAction={() => openProject(path)} />
                <Action.Push
                  title={aliases[path] ? "Edit Alias" : "Add Alias"}
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={
                    <ProjectAliasForm
                      path={path}
                      alias={aliases[path]}
                      onSaved={(alias) => setAliases((current) => ({ ...current, [path]: alias }))}
                    />
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
