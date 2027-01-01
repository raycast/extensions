import { List } from "@raycast/api";
import type { ReactElement } from "react";

export function LoadingView(props: { readonly title: string }): ReactElement {
  return <List.EmptyView icon={{ source: "icon.png" }} title={props.title} />;
}
