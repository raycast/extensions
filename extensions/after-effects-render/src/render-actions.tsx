import { Action, ActionPanel, Icon, Keyboard, Toast, confirmAlert, showToast } from "@raycast/api";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

import { writtenOutputs } from "./lib/present";
import { removeRender, stopRender, type Render } from "./lib/runner";

// The actions a render has wherever it shows up, in its progress view or in the list.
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
    const ok = await confirmAlert({
      title: "Stop this render?",
      message: "aerender stops now. Frames already written stay on disk.",
      primaryAction: { title: "Stop Render" },
    });
    if (!ok) return;
    if (stopRender(render)) {
      await showToast({ style: Toast.Style.Success, title: "Render stopped" });
    } else {
      // The process ended on its own, or it isn't ours anymore. Either way, nothing gets killed.
      await showToast({ style: Toast.Style.Failure, title: "That render isn't running anymore" });
    }
    onChange();
  };

  return (
    <ActionPanel>
      {primary}
      {running && (
        <Action
          title="Stop Render"
          icon={Icon.Stop}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
          onAction={stop}
        />
      )}
      <ActionPanel.Section>
        {outputs.length > 0 && (
          <Action.ShowInFinder
            title="Show Output in Finder"
            path={outputs[outputs.length - 1]}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        )}
        {projectThere && (
          <Action.ShowInFinder
            title="Show Project in Finder"
            path={render.projectPath}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
          />
        )}
        <Action.Open
          title="Open Log"
          icon={Icon.Text}
          target={join(render.dir, "log.txt")}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
        />
        <Action.CopyToClipboard title="Copy Log" content={render.log} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard title="Copy Project Path" content={render.projectPath} />
        {outputs.length === 0 && render.outputDir && existsSync(render.outputDir) && (
          <Action.Open title="Open Output Folder" icon={Icon.Folder} target={render.outputDir} />
        )}
        {outputs.length === 0 && !render.outputDir && existsSync(projectFolder) && (
          <Action.Open title="Open Project Folder" icon={Icon.Folder} target={projectFolder} />
        )}
      </ActionPanel.Section>
      {!running && (
        <ActionPanel.Section>
          <Action
            title="Remove from List"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => {
              removeRender(render);
              onChange();
            }}
          />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );
}
