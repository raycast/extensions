import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { open } from "node:fs/promises";
import { useEffect } from "react";

/** The last lines of the log, each identified by where it sits in the file. */
async function tail(path: string) {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const length = Math.min(size, 16384);
    const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length);
    let position = size + 1;
    const lines = buffer
      .toString()
      .split("\n")
      .reverse()
      .map((text) => {
        position -= Buffer.byteLength(text) + 1;
        return { id: String(position), text: text.trimEnd() };
      });
    return lines
      .filter((line) => line.text)
      .slice(0, 100)
      .reverse();
  } finally {
    await file.close();
  }
}

export function LiveLog({ title, path }: { title: string; path: string }) {
  const { data, error, isLoading, revalidate } = usePromise(tail, [path], { onError: () => {} });
  useEffect(() => {
    const timer = setInterval(revalidate, 1000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    // A list, because selecting the last line is the only way to open already scrolled to the bottom.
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
      {data?.map(({ id, text }) => (
        <List.Item
          key={id}
          id={id}
          title={{ value: text, tooltip: text }}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Line" content={text} />
              <Action.Open title="Open Latest Log" target={path} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
