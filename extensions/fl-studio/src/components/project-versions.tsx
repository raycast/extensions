import { Action, ActionPanel, Icon, showToast, Toast } from "@raycast/api";
import type { DiscoveredProject } from "../lib/project-scanner.js";
import { errorMessage, openProject } from "../utils.js";

export function OpenProjectAction({ title, path }: { title: string; path: string }) {
  return (
    <Action
      title={title}
      icon="fl-studio.png"
      onAction={async () => {
        try {
          await openProject(path);
        } catch (error) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not open project",
            message: errorMessage(error),
          });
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
