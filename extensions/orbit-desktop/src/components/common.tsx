import {
  Action,
  Icon,
  Keyboard,
  getApplications,
  open,
  showToast,
  Toast,
  type Image,
} from "@raycast/api";
import type { Project } from "../lib/orbit.ts";
import { projectInitials } from "../lib/project-icons.ts";
import { orbitApplication } from "../lib/installation.ts";

export function projectIcon(project: Project): Image {
  const initials = projectInitials(project.name);
  return { source: project.icon ?? initials, fallback: initials };
}

export function ConnectionActions({ refresh }: { refresh: () => void }) {
  return (
    <>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <Action
        title="Open Orbit"
        icon="orbit.png"
        onAction={async () => {
          try {
            await open(orbitApplication(await getApplications()).path);
          } catch (error) {
            await showToast({
              style: Toast.Style.Failure,
              title: "Could Not Open Orbit",
              message:
                error instanceof Error
                  ? error.message
                  : "Install Orbit and try again.",
            });
          }
        }}
      />
    </>
  );
}
