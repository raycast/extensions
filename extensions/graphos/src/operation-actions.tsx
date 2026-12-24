import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, useNavigation } from "@raycast/api";
import { collectionLabel, type OperationCollection, type OperationSummary } from "./operation-collections";
import { checkCredentials, deleteOperation, renameOperation } from "./save-operation";
import { useGraphOSWrite } from "./use-graphos-write";

type Props = { graphRef: string; collection: OperationCollection; operation: OperationSummary; refresh: () => void };

export function OperationActions(props: Props) {
  const { perform } = useGraphOSWrite();
  const { graphRef, collection, operation, refresh } = props;
  function remove() {
    return perform("Couldn't delete operation", async () => {
      const confirmed = await confirmAlert({
        title: `Delete “${operation.name}” from GraphOS?`,
        message: `${graphRef}\n${collectionLabel(collection)}\n\nThis removes the saved operation${collection.isShared ? " for everyone in this collection" : ""}. You cannot undo this in Raycast.`,
        primaryAction: { title: "Delete Operation", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
      await deleteOperation(collection, operation);
      refresh();
      return "Deleted operation";
    });
  }
  return (
    <>
      <Action.Push title="Rename Operation" icon={Icon.Pencil} target={<RenameOperation {...props} />} />
      <Action title="Delete Operation" icon={Icon.Trash} style={Action.Style.Destructive} onAction={remove} />
    </>
  );
}

function RenameOperation({ graphRef, collection, operation, refresh }: Props) {
  const { pop } = useNavigation();
  const { perform, saving } = useGraphOSWrite();
  function submit(values: { name: string }) {
    return perform("Couldn't rename operation", async () => {
      const name = values.name.trim();
      if (!name || name === operation.name) throw new Error("Enter a new operation name.");
      checkCredentials(name);
      const confirmed = await confirmAlert({
        title: `Rename “${operation.name}” to “${name}”?`,
        message: graphRef + "\n" + collectionLabel(collection),
        primaryAction: { title: "Rename Operation" },
      });
      if (!confirmed) return;
      await renameOperation(collection, operation, name);
      refresh();
      pop();
      return "Renamed operation";
    });
  }
  return (
    <Form
      navigationTitle="Rename Operation"
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename Operation" icon={Icon.Pencil} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Collection" text={collectionLabel(collection)} />
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Enter a new operation name"
        defaultValue={operation.name}
        autoFocus
      />
    </Form>
  );
}
