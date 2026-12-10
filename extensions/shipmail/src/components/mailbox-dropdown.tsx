import { List } from "@raycast/api";
import type { ReactElement } from "react";

import { ALL_MAILBOXES, type MailboxRef } from "../lib/mail";

export function MailboxDropdown(props: {
  readonly mailboxes: readonly MailboxRef[];
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <List.Dropdown tooltip="Mailbox" storeValue defaultValue={ALL_MAILBOXES} onChange={props.onChange}>
      <List.Dropdown.Item value={ALL_MAILBOXES} title="All Mailboxes" />
      {props.mailboxes.map((mailbox) => (
        <List.Dropdown.Item key={mailbox.id} value={mailbox.id} title={mailbox.email} />
      ))}
    </List.Dropdown>
  );
}
