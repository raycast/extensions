import { Action, ActionPanel, confirmAlert, Form, Icon, List, useNavigation } from "@raycast/api";
import { CreateCollectionAction } from "./collection-actions";
import { fetchOperationCollections, collectionLabel } from "./operation-collections";
import { useGraphOSWrite } from "./use-graphos-write";
import { checkDraft, saveOperation, type OperationDraft } from "./save-operation";
import { usePlatformList } from "./use-platform-list";

type Props = OperationDraft & { duplicateName?: string; onSaved?: () => void; onCollectionCreated?: () => void };

export function SaveOperationForm({ duplicateName, onSaved, onCollectionCreated, ...draft }: Props) {
  const title = duplicateName ? "Duplicate Operation" : "Save as New Operation";
  const { data, errorView, isLoading, revalidate } = usePlatformList(
    fetchOperationCollections,
    [draft.graphRef],
    "Couldn't load operation collections",
  );
  const { pop } = useNavigation();
  const { perform, saving } = useGraphOSWrite();
  if (errorView) return errorView;
  if (!data) return <Form isLoading />;
  const collections = data.operationCollections.filter(
    ({ permissions }) => permissions.canReadOperations && permissions.canEditOperations,
  );
  const create = data.permissions.canCreateCollectionInVariant && (
    <CreateCollectionAction
      graphRef={draft.graphRef}
      canShare={data.permissions.canShareCollectionInVariant}
      refresh={() => {
        revalidate();
        onCollectionCreated?.();
      }}
    />
  );
  if (!collections.length)
    return (
      <List navigationTitle={title} isLoading={isLoading}>
        <List.EmptyView
          title="No editable collections"
          description={
            create
              ? `Create a collection on ${draft.graphRef} to save this operation.`
              : `Ask for edit access on ${draft.graphRef}.`
          }
          icon={Icon.Lock}
          actions={
            <ActionPanel>
              {create}
              <Action title="Refresh Collections" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      </List>
    );

  async function submit(values: { name: string; collectionId: string }) {
    return perform("Couldn't save operation", async () => {
      const name = values.name.trim();
      if (!name) throw new Error("Enter a new operation name.");
      const collection = collections.find((c) => c.id === values.collectionId);
      if (!collection) throw new Error("Choose an operation collection.");
      checkDraft(draft, name, duplicateName !== undefined);
      const confirmed = await confirmAlert({
        title: `Save “${name}” to GraphOS?`,
        message: `${draft.graphRef}\n${collectionLabel(collection)}\n\n${collection.isShared ? "Other collection members can read this operation. " : ""}This saves the entire document and current variables, including literal values. Check for secrets before saving.`,
        primaryAction: { title: "Save New Operation" },
      });
      if (!confirmed) return;
      await saveOperation(collection, name, draft);
      onSaved?.();
      pop();
      return "Saved new operation";
    });
  }

  return (
    <Form
      navigationTitle={title}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save New Operation" icon={Icon.SaveDocument} onSubmit={submit} />
          {create}
        </ActionPanel>
      }
    >
      <Form.Description title="Variant" text={draft.graphRef} />
      <Form.TextField
        id="name"
        title="New Name"
        defaultValue={duplicateName ? `${duplicateName} Copy` : ""}
        placeholder="Enter a new operation name"
        autoFocus
      />
      <Form.Dropdown id="collectionId" title="Collection" defaultValue="" storeValue={false}>
        <Form.Dropdown.Item title="Choose a collection…" value="" />
        {collections.map((collection) => (
          <Form.Dropdown.Item key={collection.id} title={collectionLabel(collection)} value={collection.id} />
        ))}
      </Form.Dropdown>
      <Form.Description text="This saves a new operation without running it. GraphOS receives the document and variables below, not the endpoint, headers, or remembered placeholder values." />
      <Form.Separator />
      <Form.Description title="Document" text={draft.query} />
      <Form.Description title="Variables" text={draft.variables.trim() ? draft.variables : "None"} />
    </Form>
  );
}
