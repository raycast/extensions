import { useState } from "react";

import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { ApiCost } from "@/api/cost";
import { PendingTaskError } from "@/api/request";
import { ReloadAfter } from "@/components/costs/ActionsCost";
import { CostObject } from "@/types/cost";
import { withToast } from "@/utils/toast";

type Props = {
  cost: CostObject;
  reloadAfter: ReloadAfter;
};

export function NoteCost({ cost, reloadAfter }: Props) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ content: string }>({
    async onSubmit({ content }) {
      if (isSubmitting) return;

      setIsSubmitting(true);
      let isUnconfirmed = false;
      const isSaved = await withToast(
        {
          loading: "Adding note",
          success: "Successfully added note 🎉",
          failure: "Failed to add note 😥",
        },
        async () => {
          try {
            await reloadAfter(ApiCost.addNote(cost, content.trim()));
          } catch (error) {
            isUnconfirmed = error instanceof PendingTaskError;
            throw error;
          }
        },
      );
      setIsSubmitting(false);

      // inFakt may have the note already, and sending it from here again would add a second one.
      if (isSaved || isUnconfirmed) pop();
    },
    validation: {
      content: (value) => (value?.trim() ? undefined : "Enter a note"),
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Add Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Note" icon={Icon.Paragraph} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea autoFocus title="Note" placeholder="What is this cost for?" {...itemProps.content} />
    </Form>
  );
}
