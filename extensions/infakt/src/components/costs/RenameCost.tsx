import path from "node:path";
import { useState } from "react";

import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { ApiCost } from "@/api/cost";
import { ReloadAfter } from "@/components/costs/ActionsCost";
import { CostObject } from "@/types/cost";
import { fileNameError } from "@/utils/costs";
import { withToast } from "@/utils/toast";

type Props = {
  cost: CostObject;
  reloadAfter: ReloadAfter;
};

export function RenameCost({ cost, reloadAfter }: Props) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    async onSubmit({ name }) {
      if (isSubmitting) return;

      setIsSubmitting(true);
      const isSaved = await withToast(
        {
          loading: "Renaming file",
          success: "Successfully renamed file 🎉",
          failure: "Failed to rename file 😥",
        },
        () => reloadAfter(ApiCost.rename(cost, name.trim())),
      );
      setIsSubmitting(false);

      if (isSaved) pop();
    },
    initialValues: {
      // The number of a file that was only uploaded is its name.
      name: path.parse(cost.number ?? "").name,
    },
    validation: { name: fileNameError },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Rename File"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename File" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        autoFocus
        title="Name"
        placeholder="office-supplies-december"
        info="inFakt keeps the file extension."
        {...itemProps.name}
      />
    </Form>
  );
}
