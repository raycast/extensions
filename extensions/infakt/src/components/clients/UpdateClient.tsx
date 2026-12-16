import { useNavigation } from "@raycast/api";

import { ApiClient } from "@/api/client";
import { ClientForm } from "@/components/clients/ClientForm";
import { Mutate } from "@/hooks/useEntities";
import { ClientObject } from "@/types/client";
import { withToast } from "@/utils/toast";

type Props = {
  client: ClientObject;
  mutateClients: Mutate;
};

export function UpdateClient({ client, mutateClients }: Props) {
  const { pop } = useNavigation();

  return (
    <ClientForm
      submitTitle="Update Client"
      client={client}
      onSubmit={async (payload) => {
        const isChanged = Object.keys(payload.client).length > 0;
        if (!isChanged) return pop();

        const isUpdated = await withToast(
          {
            loading: "Updating client",
            success: "Successfully updated client 🎉",
            failure: "Failed to update client 😥",
          },
          () => mutateClients(ApiClient.update(client.id, payload)),
        );

        if (isUpdated) pop();
      }}
    />
  );
}
