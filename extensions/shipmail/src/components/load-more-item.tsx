import { Action, ActionPanel, Icon, List } from "@raycast/api";
import type { ReactElement } from "react";

export function LoadMoreItem(props: {
  readonly reason: "failed" | "more";
  readonly onLoadMore: () => void;
}): ReactElement {
  return (
    <List.Item
      title="Load More"
      subtitle={props.reason === "failed" ? "The next page did not load" : "More to load"}
      icon={Icon.ArrowClockwise}
      actions={
        <ActionPanel>
          <Action title="Load More" icon={Icon.ArrowClockwise} onAction={props.onLoadMore} />
        </ActionPanel>
      }
    />
  );
}
