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
  showToast,
  Toast,
} from "@raycast/api";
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Open Project in Winc",
      message: error instanceof Error ? error.message : "Check that Winc is installed and the folder is accessible.",
    });
    return;
  }
  await closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Immediate });
}

export default function SearchRecentProjects() {
  const [projects, setProjects] = useState<string[]>();
  const [error, setError] = useState<string>();

  const [aliases, setAliases] = useState<Aliases>({});
  const statuses = useGitStatuses(projects);

  useEffect(() => {
    const savedAliases = LocalStorage.allItems<Aliases>().catch(() => {
      void showToast({ style: Toast.Style.Failure, title: "Could Not Load Aliases" });
      return {};
    });
    Promise.all([readRecentProjects(), savedAliases]).then(
      ([paths, names]) => {
        setAliases(names);
        setProjects(paths);
      },
      (reason: unknown) => {
        setError(
          reason instanceof SyntaxError
            ? "Winc’s state.json contains invalid JSON. Try again later."
            : reason instanceof Error
              ? reason.message
              : "Check that Raycast can read Winc’s history and your project folders.",
        );
      },
    );
  }, []);

  return (
    <List isLoading={!projects && !error} searchBarPlaceholder="Search by alias, project name, or path…">
      {error ? (
        <List.EmptyView icon={Icon.ExclamationMark} title="Could Not Load Recent Projects" description={error} />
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
