import { ComponentProps } from "react";
import { List } from "@raycast/api";

export function PleaseCopy(props: { ready: boolean; actions?: ComponentProps<typeof List.EmptyView>["actions"] }) {
  return (
    <List isLoading={!props.ready}>
      <List.EmptyView icon={"jwt.svg"} title="Copy a JWT to your clipboard" actions={props.actions} />
    </List>
  );
}
