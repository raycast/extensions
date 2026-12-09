import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import type { Account } from "../accounts";
import { backUpSite } from "../actions";
import type { Site } from "../api/types";

const MAX_LENGTH = 255;

interface Props {
  account: Account;
  site: Pick<Site, "id" | "name"> & Partial<Pick<Site, "read_only">>;
  onDone?: () => void;
}

/** Run Backup with a description, shown in ConstellaWP next to the backup. */
export default function BackupForm({ account, site, onDone }: Props) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string | undefined>();

  return (
    <Form
      navigationTitle={`Back Up ${site.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Backup"
            icon={Icon.Upload}
            onSubmit={({ description }: { description: string }) => {
              if (description.length > MAX_LENGTH) {
                setError(`Keep it under ${MAX_LENGTH} characters.`);
                return;
              }
              pop();
              void backUpSite(account, site, description, { onDone });
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`A full backup of ${site.name}, taken now.`} />
      <Form.TextField
        id="description"
        title="Description"
        placeholder="Before the theme redesign"
        info="Optional. Shown next to the backup in ConstellaWP."
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}
