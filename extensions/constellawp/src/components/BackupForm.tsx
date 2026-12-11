import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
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

interface Values {
  description: string;
}

/**
 * Run Backup with a description, shown in ConstellaWP next to the backup. The
 * form closes once ConstellaWP accepts the backup: if it refuses, the
 * description is still there to send again.
 */
export default function BackupForm({ account, site, onDone }: Props) {
  const { pop } = useNavigation();
  const [isSending, setIsSending] = useState(false);
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { description: "" },
    validation: {
      description: (value) =>
        value && value.length > MAX_LENGTH ? `Keep it under ${MAX_LENGTH} characters.` : undefined,
    },
    onSubmit: ({ description }) => {
      if (isSending) return;
      setIsSending(true);
      void backUpSite(account, site, description, {
        onDone,
        onAccepted: pop,
        onRefused: () => setIsSending(false),
      });
    },
  });

  return (
    <Form
      isLoading={isSending}
      navigationTitle={`Back Up ${site.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Backup" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text={`A full backup of ${site.name}, taken now.`} />
      <Form.TextField
        title="Description"
        placeholder="Before the theme redesign"
        info="Optional. Shown next to the backup in ConstellaWP."
        {...itemProps.description}
      />
    </Form>
  );
}
