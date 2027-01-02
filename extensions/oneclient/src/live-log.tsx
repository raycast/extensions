import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { copyRedacted, CopyLogActions, shownNames } from "./copy";
import { readLog, tail } from "./logs";

export function LiveLog({ title, path }: { title: string; path: string }) {
  const { data, error, isLoading, revalidate } = usePromise(tail, [path], { onError: () => {} });
  useEffect(() => {
    if (!path.endsWith(".log")) return;
    const timer = setInterval(revalidate, 1000);
    return () => clearInterval(timer);
  }, [path, revalidate]);

  return (
    <List
      navigationTitle={title}
      isLoading={isLoading}
      searchBarPlaceholder="Filter the log"
      selectedItemId={data?.at(-1)?.id}
    >
      {error && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Read Log"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      )}
      {data?.map(({ id, text }, index) => (
        <List.Item
          key={id}
          id={id}
          title={{ value: text, tooltip: text }}
          actions={
            <ActionPanel>
              <Action
                title="Copy Line"
                icon={Icon.Clipboard}
                onAction={() =>
                  copyRedacted(
                    "line",
                    async () =>
                      data
                        .slice(0, index + 1)
                        .map((line) => line.text)
                        .join("\n"),
                    shownNames(),
                    undefined,
                    () => readLog(path),
                  )
                }
              />
              <Action.Open title="Open Log" target={path} />
              <CopyLogActions name={title} path={path} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
