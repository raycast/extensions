import { Action, ActionPanel, Alert, Icon, Keyboard, Toast, confirmAlert, showToast } from "@raycast/api";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

import { writtenOutputs } from "./lib/present";
import { removeRender, stopRender, type Render } from "./lib/runner";

// The actions a render has wherever it shows up, in its progress view or in the list.
// Safe actions come first, so ↵ and ⌘↵ never stop or delete anything. Stop and Remove are last.
export function RenderActions({
  render,
  onChange,
  primary,
}: {
  render: Render;
  onChange: () => void;
  primary?: React.ReactNode;
}) {
  // Only files and folders that exist: Show in Finder fails on a path that isn't there.
  const outputs = writtenOutputs(render);
  const projectThere = existsSync(render.projectPath);
  const projectFolder = dirname(render.projectPath);
  const running = render.status === "running";

  const stop = async () => {
    const confirmed = await confirmAlert({
      title: "Stop this render?",
      message: "aerender stops now. Frames already written stay on disk.",
      primaryAction: { title: "Stop Render", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    if (stopRender(render)) {
      await showToast({ style: Toast.Style.Success, title: "Render stopped" });
    } else {
      // The process ended on its own, or it isn't ours anymore. Either way, nothing gets killed.
      await showToast({ style: Toast.Style.Failure, title: "That render isn't running anymore" });
    }
    onChange();
  };

  const remove = async () => {
    const confirmed = await confirmAlert({
      title: "Remove this render from the list?",
      message: "Its log is deleted. The rendered files stay where they are.",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    removeRender(render);
    onChange();
  };

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary}
        {outputs.length > 0 && (
          <Action.ShowInFinder
            title="Show Output in Finder"
            path={outputs[outputs.length - 1]}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        )}
        <Action.Open
          title="Open Log"
          icon={Icon.Text}
          target={join(render.dir, "log.txt")}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
        />
        {outputs.length === 0 && render.outputDir && existsSync(render.outputDir) && (
          <Action.Open title="Open Output Folder" icon={Icon.Folder} target={render.outputDir} />
        )}
        {outputs.length === 0 && !render.outputDir && existsSync(projectFolder) && (
          <Action.Open title="Open Project Folder" icon={Icon.Folder} target={projectFolder} />
        )}
        {projectThere && (
          <Action.ShowInFinder
            title="Show Project in Finder"
            path={render.projectPath}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy Log" content={render.log} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard title="Copy Project Path" content={render.projectPath} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {running ? (
          <Action
            title="Stop Render"
            icon={Icon.Stop}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
            onAction={stop}
          />
        ) : (
          <Action
            title="Remove from List"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={remove}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
