import { Action, ActionPanel, confirmAlert, Form, Icon, useNavigation } from "@raycast/api";
import { writeCollection, type CollectionChange } from "./collection-writes";
import { collectionLabel, type OperationCollection } from "./operation-collections";
import { checkCredentials } from "./save-operation";
import { useGraphOSWrite } from "./use-graphos-write";

type Props = { graphRef: string; refresh: () => void };
type CreateProps = Props & { canShare: boolean };
type ExistingProps = Props & { collection: OperationCollection };

export function CreateCollectionAction(props: CreateProps) {
  return (
    <Action.Push title="Create Collection" icon={Icon.Folder} target={<CollectionForm {...props} mode="create" />} />
  );
}

export function CollectionActions(props: ExistingProps) {
  const { collection, graphRef, refresh } = props;
  const { perform } = useGraphOSWrite();
  function favorite() {
    return perform("Couldn't update favorites", async () => {
      await writeCollection(graphRef, { type: "favorite", collection });
      refresh();
      return collection.isFavorite ? "Removed collection from favorites" : "Added collection to favorites";
    });
  }
  return (
    <>
      <Action
        title={collection.isFavorite ? "Unfavorite Collection" : "Favorite Collection"}
        icon={collection.isFavorite ? Icon.StarDisabled : Icon.Star}
        onAction={favorite}
      />
      {collection.permissions.canManage && (
        <>
          <Action.Push
            title="Rename Collection"
            icon={Icon.Pencil}
            target={<CollectionForm {...props} mode="rename" />}
          />
          <Action.Push
            title="Edit Collection Description"
            icon={Icon.TextDocument}
            target={<CollectionForm {...props} mode="describe" />}
          />
        </>
      )}
    </>
  );
}

type FormProps = (CreateProps & { mode: "create" }) | (ExistingProps & { mode: "rename" | "describe" });
const labels = { create: "Create Collection", rename: "Rename Collection", describe: "Edit Collection Description" };
const success = {
  create: "Created collection",
  rename: "Renamed collection",
  describe: "Updated collection description",
};

function CollectionForm(props: FormProps) {
  const { perform, saving } = useGraphOSWrite();
  const { pop } = useNavigation();
  const { mode, graphRef, refresh } = props;
  const title = labels[mode];
  const existing = props.mode === "create" ? undefined : props.collection;
  function submit(values: { name?: string; description?: string; shared?: boolean }) {
    return perform("Couldn't save collection", async () => {
      const name = values.name?.trim() ?? "";
      const description = values.description ?? "";
      if (mode !== "describe" && !name) throw new Error("Enter a collection name.");
      if (
        (mode === "rename" && name === existing?.name) ||
        (mode === "describe" && description === (existing?.description ?? ""))
      )
        throw new Error("Make a change before saving.");
      checkCredentials(name, description);
      const change: CollectionChange =
        props.mode === "create"
          ? { type: "create", name, description, shared: props.canShare && !!values.shared }
          : props.mode === "rename"
            ? { type: "rename", collection: props.collection, name }
            : { type: "describe", collection: props.collection, description };
      const shared = change.type === "create" ? change.shared : change.collection.isShared;
      const destination = existing ? collectionLabel(existing) : `${shared ? "Shared" : "Personal"} · ${name}`;
      const confirmed = await confirmAlert({
        title: mode === "create" ? "Create this collection?" : "Save changes to this collection?",
        message: [
          graphRef,
          destination,
          mode === "rename" ? "New name: " + name : "",
          shared ? "Your organization can see this collection." : "",
        ]
          .filter(Boolean)
          .join("\n"),
        primaryAction: { title: mode === "create" ? title : "Save Changes" },
      });
      if (!confirmed) return;
      await writeCollection(graphRef, change);
      refresh();
      pop();
      return success[mode];
    });
  }
  return (
    <Form
      navigationTitle={title}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "create" ? title : "Save Changes"}
            icon={Icon.SaveDocument}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Variant" text={graphRef} />
      {existing && <Form.Description title="Collection" text={collectionLabel(existing)} />}
      {mode !== "describe" && (
        <Form.TextField
          id="name"
          title="Name"
          placeholder="Enter a collection name"
          defaultValue={existing?.name ?? ""}
          autoFocus
        />
      )}
      {mode !== "rename" && (
        <Form.TextArea
          id="description"
          title="Description"
          placeholder="Describe this collection (optional)"
          defaultValue={existing?.description ?? ""}
        />
      )}
      {props.mode === "create" && props.canShare && (
        <Form.Checkbox
          id="shared"
          title="Visibility"
          label="Share with my organization"
          defaultValue={false}
          storeValue={false}
        />
      )}
    </Form>
  );
}
