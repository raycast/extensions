import { Action, ActionPanel, Detail, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { runPulseBar } from "./utils";

export function PulseBarCommandView({ args }: { args: string[] }) {
  const { data, isLoading, revalidate } = usePromise(
    async (cmdArgs: string[]) => runPulseBar(cmdArgs),
    [args],
  );

  const markdown = data?.markdown ?? `Running \`pulsebar ${args.join(" ")}\`…`;
  const raw = data?.raw ?? "";

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          {raw ? (
            <Action.CopyToClipboard title="Copy Output" content={raw} />
          ) : null}
          <Action.OpenInBrowser
            title="Open PulseBar Releases"
            url="https://github.com/gaecoli/pulsebar/releases"
          />
        </ActionPanel>
      }
    />
  );
}
