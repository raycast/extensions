import { useState } from "react";

import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  confirmAlert,
  launchCommand,
} from "@raycast/api";

import { ApiClient } from "@/api/client";
import { UpdateClient } from "@/components/clients/UpdateClient";
import { CreateInvoice } from "@/components/invoices/CreateInvoice";
import { useClients } from "@/hooks/useClients";
import { Mutate } from "@/hooks/useEntities";
import { ClientObject } from "@/types/client";
import { clientLabel, matchesSearch } from "@/utils/labels";
import { Shortcuts } from "@/utils/shortcuts";
import { withToast } from "@/utils/toast";

export function SearchClients() {
  const [searchText, setSearchText] = useState("");

  const { clientsIsLoading, clientsData, clientsPagination, clientsMutate } = useClients({
    loadAll: searchText !== "",
  });

  return (
    <List
      isLoading={clientsIsLoading}
      pagination={clientsPagination}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search clients..."
    >
      {clientsData
        .filter((client) =>
          matchesSearch(searchText, [clientLabel(client), client.first_name, client.last_name, client.email]),
        )
        .map((client) => (
          <ClientListItem key={client.id} client={client} mutateClients={clientsMutate} />
        ))}
    </List>
  );
}

type ClientListItemProps = {
  client: ClientObject;
  mutateClients: Mutate;
};

function ClientListItem({ client, mutateClients }: ClientListItemProps) {
  async function deleteClient() {
    const isConfirmed = await confirmAlert({
      title: "Delete Client",
      message: `Are you sure you want to delete ${clientLabel(client)}?`,
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) return;

    await withToast(
      {
        loading: "Deleting client",
        success: "Successfully deleted client 🎉",
        failure: "Failed to delete client 😥",
      },
      () => mutateClients(ApiClient.delete(client.id)),
    );
  }

  return (
    <List.Item
      title={clientLabel(client)}
      icon={{
        source: Icon.Person,
        tintColor: Color.PrimaryText,
      }}
      accessories={[
        {
          text: client.email,
        },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Client Company Name"
              content={clientLabel(client)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard title="Copy Client ID" content={client.id} shortcut={Shortcuts.CopyId} />
            {client.email ? (
              <Action.CopyToClipboard
                title="Copy Client Email"
                content={client.email}
                shortcut={Shortcuts.CopyDetail}
              />
            ) : null}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.Push
              title="Create Invoice for Client"
              icon={Icon.NewDocument}
              shortcut={Shortcuts.CreateInvoice}
              target={<CreateInvoice client={client} />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Create Client"
              icon={Icon.AddPerson}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={async () => {
                await launchCommand({ name: "create_client", type: LaunchType.UserInitiated });
              }}
            />
            <Action.Push
              title="Edit Client"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={<UpdateClient client={client} mutateClients={mutateClients} />}
            />
            <Action
              title="Delete Client"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={deleteClient}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
