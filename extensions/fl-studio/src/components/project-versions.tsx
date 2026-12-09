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

export function ProjectVersionsSubmenu({ project }: { project: DiscoveredProject }) {
  return (
    <ActionPanel.Submenu
      title="Open Version"
      icon={Icon.Clock}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "return" },
        Windows: { modifiers: ["ctrl", "shift"], key: "return" },
      }}
    >
      {project.files.map((file) => (
        <OpenProjectAction
          key={file.path}
          title={file.path === project.latestFile.path ? `${file.name} (Latest)` : file.name}
          path={file.path}
        />
      ))}
    </ActionPanel.Submenu>
  );
}
