import { Action, ActionPanel, Detail } from "@raycast/api";
import { useEffect, useState } from "react";
import { runPulseBar } from "./utils";

export function PulseBarCommandView({
  title,
  args,
}: {
  title: string;
  args: string[];
}) {
  const [markdown, setMarkdown] = useState<string>(
    `Running \`pulsebar ${args.join(" ")}\`…`,
  );
  const [raw, setRaw] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  async function refresh() {
    setIsLoading(true);
    const res = await runPulseBar(args);
    setRaw(res.raw);
    setMarkdown(res.markdown);
    setIsLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <Detail
      navigationTitle={title}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={refresh}
          />
          {raw ? (
            <Action.CopyToClipboard title="Copy Output" content={raw} />
          ) : null}
          <Action.OpenInBrowser
            title="Pulsebar Releases"
            url="https://github.com/gaecoli/pulsebar/releases"
          />
        </ActionPanel>
      }
    />
  );
}
