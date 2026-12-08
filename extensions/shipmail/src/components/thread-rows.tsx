import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import type { ThreadItem } from "../lib/mail";
import type { ViewSession } from "../lib/session";
import { ThreadListItem } from "./thread-list-item";

export function ThreadRows(props: {
  readonly command: CommandName;
  readonly session: ViewSession;
  readonly items: readonly ThreadItem[];
  readonly showMailbox: boolean;
  readonly onChanged: () => void;
}): ReactElement {
  return (
    <>
      {props.items.map((item) => (
        <ThreadListItem
          key={item.key}
          command={props.command}
          session={props.session}
          item={item}
          showMailbox={props.showMailbox}
          onChanged={props.onChanged}
        />
      ))}
    </>
  );
}
