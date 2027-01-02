import { Action, ActionPanel, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { DiscoveredProject } from "../lib/project-scanner.js";
import { openProject } from "../utils.js";

export function OpenProjectAction({ title, path }: { title: string; path: string }) {
  return (
    <Action
      title={title}
      icon="fl-studio.png"
      onAction={async () => {
        try {
          await openProject(path);
        } catch (error) {
          await showFailureToast(error, { title: "Could not open project" });
        }
      }}
    />
  );
}

function groupProjectVersions(files: DiscoveredProject["files"]) {
  const groups = new Map<string, DiscoveredProject["files"]>();
  for (const file of files) {
    const key = file.relativeDir ?? "";
    const existing = groups.get(key);
    if (existing) existing.push(file);
    else groups.set(key, [file]);
  }
  return [...groups.entries()].sort(([dirA, filesA], [dirB, filesB]) => {
    if (dirA === "" && dirB !== "") return -1;
    if (dirB === "" && dirA !== "") return 1;
    return (filesB[0]?.modifiedAt ?? 0) - (filesA[0]?.modifiedAt ?? 0) || dirA.localeCompare(dirB, "en");
  });
}

export function ProjectVersionsSubmenu({ project }: { project: DiscoveredProject }) {
  const hasNested = project.files.some((file) => Boolean(file.relativeDir));

  return (
    <ActionPanel.Submenu
      title="Open Version"
      icon={Icon.Clock}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "return" },
        Windows: { modifiers: ["ctrl", "shift"], key: "return" },
      }}
    >
      {hasNested
        ? groupProjectVersions(project.files).map(([relativeDir, files]) => (
            <ActionPanel.Section key={relativeDir || "."} title={relativeDir || "Project Folder"}>
              {files.map((file) => (
                <OpenProjectAction
                  key={file.path}
                  title={file.path === project.latestFile.path ? `${file.name} (Latest)` : file.name}
                  path={file.path}
                />
              ))}
            </ActionPanel.Section>
          ))
        : project.files.map((file) => (
            <OpenProjectAction
              key={file.path}
              title={file.path === project.latestFile.path ? `${file.name} (Latest)` : file.name}
              path={file.path}
            />
          ))}
    </ActionPanel.Submenu>
  );
}
