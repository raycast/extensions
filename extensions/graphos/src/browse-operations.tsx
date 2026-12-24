import { Action, ActionPanel, Clipboard, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { GraphQLError } from "graphql/error";
import { clipboardOperation } from "./operation";
import { fetchCollection, fetchOperationCollections, type OperationCollection } from "./operation-collections";
import { RunOperationForm, SavedOperationForm, type RunTarget } from "./run-operation";
import { usePlatformList } from "./use-platform-list";

function NewOperationAction({ target }: { target: RunTarget }) {
  const { push } = useNavigation();
  async function fromClipboard() {
    try {
      const text = await Clipboard.readText();
      if (!text?.trim()) throw new Error("Copy a GraphQL operation first.");
      const starter = clipboardOperation(text);
      push(<RunOperationForm target={target} starter={starter} />);
    } catch (error) {
      await showFailureToast(
        error instanceof GraphQLError ? new Error("Copy a valid GraphQL document without Markdown fences.") : error,
        { title: "Couldn't import operation" },
      );
    }
  }
  return (
    <>
      <Action.Push
        title="New Operation"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<RunOperationForm target={target} />}
      />
      <Action title="New Operation from Clipboard" icon={Icon.Clipboard} onAction={fromClipboard} />
    </>
  );
}

export function BrowseOperations({
  graphRef,
  explorerUrl,
  navigationTitle,
}: {
  graphRef: string;
  explorerUrl: string;
  navigationTitle?: string;
}) {
  const { data, isLoading, errorView } = usePlatformList(
    fetchOperationCollections,
    [graphRef],
    "Couldn't load operation collections",
  );
  if (errorView) {
    return errorView;
  }

  if (isLoading || !data) {
    return <List navigationTitle={navigationTitle} isLoading />;
  }

  const target = { graphRef, endpoint: data.url ?? "", explorerUrl };
  const collections = data.operationCollections;
  return (
    <List
      navigationTitle={navigationTitle}
      searchBarPlaceholder={navigationTitle ? "Search operation collections" : `Search collections in ${graphRef}`}
    >
      <List.EmptyView
        icon={Icon.Folder}
        title={collections.length ? "No matching operation collections" : "No operation collections"}
        actions={
          <ActionPanel>
            <NewOperationAction target={target} />
          </ActionPanel>
        }
      />
      {[false, true].map((isShared) => {
        const title = isShared ? "Shared" : "Personal";
        return (
          <List.Section key={title} title={title}>
            {collections
              .filter((collection) => collection.isShared === isShared)
              .map((collection) => (
                <OperationCollectionItem key={collection.id} collection={collection} target={target} />
              ))}
          </List.Section>
        );
      })}
    </List>
  );
}

type CollectionProps = { collection: OperationCollection; target: RunTarget };

function OperationCollectionItem({ collection, target }: CollectionProps) {
  return (
    <List.Item
      title={collection.name}
      icon={collection.permissions.canReadOperations ? Icon.Folder : Icon.Lock}
      actions={
        <ActionPanel>
          <Action.Push
            title="View Saved Operations"
            icon={Icon.List}
            target={<SavedOperations collection={collection} target={target} />}
          />
          <NewOperationAction target={target} />
        </ActionPanel>
      }
    />
  );
}

function SavedOperations({ collection, target }: CollectionProps) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    fetchCollection,
    [collection],
    "Couldn't load saved operations",
  );
  if (errorView) {
    return errorView;
  }

  const refresh = (
    <Action
      title="Refresh Saved Operations"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => revalidate()}
    />
  );
  return (
    <List navigationTitle={collection.name} isLoading={isLoading} searchBarPlaceholder="Search saved operations">
      {data === null ? (
        <List.EmptyView
          icon={Icon.Lock}
          title="No access to saved operations"
          description="You don't have permission to read saved operations in this collection."
        />
      ) : (
        <List.EmptyView
          icon={Icon.Code}
          title={data?.operations.length ? "No matching saved operations" : "No saved operations"}
          actions={
            <ActionPanel>
              <NewOperationAction target={target} />
              {refresh}
            </ActionPanel>
          }
        />
      )}
      {data?.operations.map((operation) => (
        <List.Item
          key={operation.id}
          title={operation.name}
          icon={Icon.Code}
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Saved Operation"
                icon={Icon.Code}
                target={<SavedOperationForm target={target} collectionId={collection.id} operationId={operation.id} />}
              />
              <NewOperationAction target={target} />
              {refresh}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
