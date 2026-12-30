import { Form, useNavigation } from "@raycast/api";

import { ApiClient } from "@/api/client";
import { ClientForm } from "@/components/clients/ClientForm";
import { Mutate } from "@/hooks/useEntities";
import { ClientObject } from "@/types/client";
import { openListAfterSaving } from "@/utils/commands";
import { withToast } from "@/utils/toast";

type Props = {
  draftValues?: Form.Values;
  /** Set when the client is created from an invoice form, which gets the client and is shown again. */
  forInvoice?: { mutateClients: Mutate; onCreated: (client: ClientObject) => void };
};

export function CreateClient({ draftValues, forInvoice }: Props) {
  const { pop } = useNavigation();

  return (
    <ClientForm
      submitTitle="Create Client"
      draftValues={draftValues}
      isNested={!!forInvoice}
      onSubmit={async (payload) => {
        const isCreated = await withToast(
          {
            loading: "Adding client",
            success: "Successfully created client 🎉",
            failure: "Failed to create client 😥",
          },
          async () => {
            if (!forInvoice) return ApiClient.create(payload);
            forInvoice.onCreated(await forInvoice.mutateClients(ApiClient.create(payload)));
          },
        );
        if (!isCreated) return;

        if (forInvoice) pop();
        else await openListAfterSaving("search_clients", "The client was created");
      }}
    />
  );
}
