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
  const metadata = data?.metadata ?? [];

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        metadata.length > 0 ? (
          <Detail.Metadata>
            {metadata.map((item) =>
              item.isTag ? (
                <Detail.Metadata.TagList key={item.title} title={item.title}>
                  <Detail.Metadata.TagList.Item
                    text={item.text}
                    color={item.color}
                  />
                </Detail.Metadata.TagList>
              ) : (
                <Detail.Metadata.Label
                  key={item.title}
                  title={item.title}
                  text={item.text}
                />
              ),
            )}
          </Detail.Metadata>
        ) : undefined
      }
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
