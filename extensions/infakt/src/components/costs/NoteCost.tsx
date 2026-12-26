import { useState } from "react";

import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { ApiCost } from "@/api/cost";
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
      const isSaved = await withToast(
        {
          loading: "Adding note",
          success: "Successfully added note 🎉",
          failure: "Failed to add note 😥",
        },
        () => reloadAfter(ApiCost.addNote(cost, content.trim())),
      );
      setIsSubmitting(false);

      if (isSaved) pop();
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
