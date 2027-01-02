import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lull } from "./lull";
import { Failure, inlineError } from "./status";

const onOff = (value: boolean) => (value ? "On" : "Off");

export default function Diagnostics() {
  const { data, error, revalidate } = usePromise(async () => lull("diagnostics"), [], inlineError);
  if (error) return <Failure navigationTitle="Diagnostics" error={error} retry={revalidate} />;
  if (!data) return <Detail isLoading navigationTitle="Diagnostics" />;

  const displays = data.displays
    .map(({ name, size, scale }) => `- ${name} · ${size.join(" × ")} @ ${scale}×`)
    .join("\n");
  const markdown = `# Lull ${data.version} (${data.build})
${data.macOS}

## Displays
${displays}

## Focus
- Blur backend · ${data.blurBackend}
- Overlays · ${data.overlays}
- Evaluations · ${data.evaluations}
- Stage Manager · ${onOff(data.stageManager)}
- Accessibility · ${data.accessibility ? "Allowed" : "Not allowed"}
- Reduce Transparency · ${onOff(data.reduceTransparency)}`;

  return (
    <Detail
      navigationTitle="Diagnostics"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Diagnostics JSON"
            icon={Icon.Clipboard}
            content={JSON.stringify(data, null, 2)}
            concealed
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
          <Action.OpenInBrowser
            title="Report a Problem"
            icon={Icon.Bug}
            url="https://github.com/dlev02/Lull/issues/new?title=Raycast%20extension%3A%20"
          />
        </ActionPanel>
      }
    />
  );
}
