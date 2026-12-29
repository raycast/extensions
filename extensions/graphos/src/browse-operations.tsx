import { Action, ActionPanel, Clipboard, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { GraphQLError } from "graphql/error";
import { CollectionActions, CreateCollectionAction } from "./collection-actions";
import { OperationActions } from "./operation-actions";
import { clipboardOperation } from "./operation";
import { fetchCollection, fetchOperationCollections, type OperationCollection } from "./operation-collections";
import { RunOperationForm, SavedOperationForm, type RunTarget } from "./run-operation";
import { usePlatformList } from "./use-platform-list";

function NewOperationAction({ target, onSaved }: { target: RunTarget; onSaved: () => void }) {
  const { push } = useNavigation();
  async function fromClipboard() {
    try {
      const text = await Clipboard.readText();
      if (!text?.trim()) throw new Error("Copy a GraphQL operation first.");
      const starter = clipboardOperation(text);
      push(<RunOperationForm target={target} starter={starter} onSaved={onSaved} />);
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
        target={<RunOperationForm target={target} onSaved={onSaved} />}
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
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    fetchOperationCollections,
    [graphRef],
    "Couldn't load operation collections",
  );
  if (errorView) {
    return errorView;
  }

  if (!data) {
    return <List navigationTitle={navigationTitle} isLoading />;
  }

  const target = { graphRef, endpoint: data.url ?? "", explorerUrl, onCollectionCreated: revalidate };
  const collections = data.operationCollections.toSorted((a, b) => Number(b.isFavorite) - Number(a.isFavorite));
  const actions = (
    <>
      <NewOperationAction target={target} onSaved={revalidate} />
      {data.permissions.canCreateCollectionInVariant && (
        <CreateCollectionAction
          graphRef={graphRef}
          canShare={data.permissions.canShareCollectionInVariant}
          refresh={revalidate}
        />
      )}
      <Action
        title="Refresh Collections"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => revalidate()}
      />
    </>
  );
  return (
    <List
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      searchBarPlaceholder={navigationTitle ? "Search operation collections" : `Search collections in ${graphRef}`}
    >
      <List.EmptyView
        icon={Icon.Folder}
        title={collections.length ? "No matching operation collections" : "No operation collections"}
        actions={<ActionPanel>{actions}</ActionPanel>}
      />
      {[false, true].map((isShared) => {
        const title = isShared ? "Shared" : "Personal";
        return (
          <List.Section key={title} title={title}>
            {collections
              .filter((collection) => collection.isShared === isShared)
              .map((collection) => (
                <List.Item
                  key={collection.id}
                  id={collection.id}
                  title={collection.name}
                  subtitle={collection.description ?? undefined}
                  icon={collection.permissions.canReadOperations ? Icon.Folder : Icon.Lock}
                  accessories={collection.isFavorite ? [{ icon: Icon.Star, tooltip: "Favorite" }] : []}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="View Saved Operations"
                        icon={Icon.List}
                        target={<SavedOperations collection={collection} target={target} />}
                      />
                      {actions}
                      <ActionPanel.Section>
                        <CollectionActions collection={collection} graphRef={graphRef} refresh={revalidate} />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
        );
      })}
    </List>
  );
}

type CollectionProps = { collection: OperationCollection; target: RunTarget };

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
    <List
      navigationTitle={data?.name ?? collection.name}
      isLoading={isLoading}
      searchBarPlaceholder="Search saved operations"
    >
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
              <NewOperationAction target={target} onSaved={revalidate} />
              {refresh}
            </ActionPanel>
          }
        />
      )}
      {data?.operations.map((operation) => (
        <List.Item
          key={operation.id}
          id={operation.id}
          title={operation.name}
          icon={Icon.Code}
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Saved Operation"
                icon={Icon.Code}
                target={
                  <SavedOperationForm
                    target={target}
                    collectionId={collection.id}
                    operationId={operation.id}
                    onChange={revalidate}
                  />
                }
              />
              <NewOperationAction target={target} onSaved={revalidate} />
              {refresh}
              <ActionPanel.Section>
                <Action.Push
                  title="Duplicate Operation"
                  icon={Icon.Duplicate}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  target={
                    <SavedOperationForm
                      target={target}
                      collectionId={collection.id}
                      operationId={operation.id}
                      duplicate
                      onChange={revalidate}
                    />
                  }
                />
                {data.permissions.canEditOperations && (
                  <OperationActions
                    graphRef={target.graphRef}
                    collection={data}
                    operation={operation}
                    refresh={revalidate}
                  />
                )}
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
