import { Action, ActionPanel, confirmAlert, Form, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { GraphQLError } from "graphql/error";
import { useRef, useState } from "react";
import { fetchOperationCollections, type OperationCollection } from "./operation-collections";
import { checkDraft, saveOperation, type OperationDraft } from "./save-operation";
import { usePlatformList } from "./use-platform-list";

function label(collection: OperationCollection) {
  return `${collection.isShared ? "Shared" : "Personal"} · ${collection.name}`;
}

export function SaveOperationForm(draft: OperationDraft) {
  const { data, errorView, isLoading, revalidate } = usePlatformList(
    fetchOperationCollections,
    [draft.graphRef],
    "Couldn't load operation collections",
  );
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  if (errorView) return errorView;
  if (!data) return <Form isLoading />;
  const collections = data.operationCollections.filter(
    ({ permissions }) => permissions.canReadOperations && permissions.canEditOperations,
  );
  if (!collections.length)
    return (
      <List navigationTitle="Save as New Operation" isLoading={isLoading}>
        <List.EmptyView
          title="No editable collections"
          description={`Create a collection in Studio or ask for edit access on ${draft.graphRef}.`}
          icon={Icon.Lock}
          actions={
            <ActionPanel>
              <Action title="Refresh Collections" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      </List>
    );

  async function submit(values: { name: string; collectionId: string }) {
    if (busy.current) return;
    busy.current = true;
    try {
      const name = values.name.trim();
      if (!name) throw new Error("Enter a new operation name.");
      const collection = collections.find((c) => c.id === values.collectionId);
      if (!collection) throw new Error("Choose an operation collection.");
      checkDraft(draft, name);
      const confirmed = await confirmAlert({
        title: `Save “${name}” to GraphOS?`,
        message: `${draft.graphRef}\n${label(collection)}\n\n${collection.isShared ? "Other collection members can read this operation. " : ""}This saves the entire document and current variables, including literal values. Check for secrets before saving.`,
        primaryAction: { title: "Save New Operation" },
      });
      if (!confirmed) return;
      setSaving(true);
      await saveOperation(collection, name, draft);
    } catch (error) {
      const message =
        error instanceof GraphQLError
          ? "Check the GraphQL syntax before saving."
          : error instanceof Error
            ? error.message
            : "Check the collection before trying again.";
      await showFailureToast(new Error(message), { title: "Couldn't save operation" });
      return;
    } finally {
      busy.current = false;
      setSaving(false);
    }
    pop();
    await showToast({ style: Toast.Style.Success, title: "Saved new operation", message: values.name.trim() });
  }

  return (
    <Form
      navigationTitle="Save as New Operation"
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save New Operation" icon={Icon.SaveDocument} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Variant" text={draft.graphRef} />
      <Form.TextField id="name" title="New Name" placeholder="Enter a new operation name" autoFocus />
      <Form.Dropdown id="collectionId" title="Collection" defaultValue="" storeValue={false}>
        <Form.Dropdown.Item title="Choose a collection…" value="" />
        {collections.map((collection) => (
          <Form.Dropdown.Item key={collection.id} title={label(collection)} value={collection.id} />
        ))}
      </Form.Dropdown>
      <Form.Description text="This saves a new operation without running it. GraphOS receives the document and variables below, not the endpoint, headers, or remembered placeholder values." />
      <Form.Separator />
      <Form.Description title="Document" text={draft.query} />
      <Form.Description title="Variables" text={draft.variables.trim() ? draft.variables : "None"} />
    </Form>
  );
}
