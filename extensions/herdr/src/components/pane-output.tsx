import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { readPane } from "../lib/herdr";
import { markdownCode } from "../lib/parsers";
import { getOutputLines, getRefreshIntervalMs } from "../lib/preferences";
import type { HerdrTarget } from "../lib/types";
import { ErrorView, shortcuts } from "../lib/ui";

function readPaneForTarget(
  _targetKey: string,
  target: string,
  lines: number,
  isAgent: boolean,
  targetRef?: HerdrTarget,
): Promise<string> {
  return readPane(target, lines, isAgent, targetRef);
}

export function PaneOutput({
  target,
  targetRef,
  title,
  isAgent = false,
}: {
  target: string;
  targetRef?: HerdrTarget;
  title: string;
  isAgent?: boolean;
}) {
  const lines = getOutputLines();
  const targetKey = targetRef?.key ?? "current";
  const result = useCachedPromise(readPaneForTarget, [targetKey, target, lines, isAgent, targetRef], {
    keepPreviousData: true,
  });

  useEffect(() => {
    const timer = setInterval(() => void result.revalidate(), getRefreshIntervalMs());
    return () => clearInterval(timer);
  }, [result.revalidate]);

  if (result.error && !result.data) return <ErrorView error={result.error} onRetry={result.revalidate} />;
  const output = result.data ? result.data.replace(/\s+$/, "") : "No terminal output yet.";

  return (
    <Detail
      navigationTitle={title}
      isLoading={result.isLoading}
      markdown={`# ${title}\n\n${markdownCode(output)}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Target" text={target} />
          <Detail.Metadata.Label title="Source" text={`Recent unwrapped · ${lines} lines`} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh Output"
            icon={Icon.ArrowClockwise}
            shortcut={shortcuts.refresh}
            onAction={result.revalidate}
          />
          <Action.CopyToClipboard title="Copy Output" content={output} shortcut={{ modifiers: ["cmd"], key: "c" }} />
        </ActionPanel>
      }
    />
  );
}
