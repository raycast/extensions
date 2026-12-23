import { Action, ActionPanel, Clipboard, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { GraphQLError } from "graphql/error";
import { clipboardOperation } from "./operation";
import { queryPlatformApi } from "./platform-api";
import { RunOperationForm, SavedOperationForm, type RunTarget } from "./run-operation";
import { usePlatformList } from "./use-platform-list";

const OPERATION_COLLECTIONS = /* GraphQL */ `
  query OperationCollections($graphRef: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        url
        operationCollections {
          id
          name
          isShared
          permissions {
            canReadOperations
          }
        }
      }
    }
  }
`;

const SAVED_OPERATIONS = /* GraphQL */ `
  query SavedOperations($collectionId: ID!) {
    me {
      __typename
    }
    operationCollection(id: $collectionId) {
      __typename
      ... on OperationCollection {
        operations {
          id
          name
        }
      }
      ... on NotFoundError {
        message
      }
      ... on ValidationError {
        message
      }
    }
  }
`;

type OperationCollection = {
  id: string;
  name: string;
  isShared: boolean;
  permissions: { canReadOperations: boolean };
};

type SavedOperation = { id: string; name: string };

type VariantResult =
  | { __typename: "GraphVariant"; url: string | null; operationCollections: OperationCollection[] }
  | { __typename: "InvalidRefFormat"; message: string }
  | null;

type OperationCollectionResult =
  | { __typename: "OperationCollection"; operations: SavedOperation[] }
  | { __typename: "PermissionError" }
  | { __typename: "NotFoundError" | "ValidationError"; message: string };

async function fetchOperationCollections(graphRef: string) {
  const { variant } = await queryPlatformApi<{ variant: VariantResult }>(OPERATION_COLLECTIONS, { graphRef });
  if (!variant) {
    throw new Error(`Can't find or access ${graphRef}.`);
  }
  if (variant.__typename === "InvalidRefFormat") {
    throw new Error(variant.message);
  }
  return variant;
}

async function fetchSavedOperations(collection: OperationCollection): Promise<SavedOperation[] | null> {
  if (!collection.permissions.canReadOperations) {
    return null;
  }

  const { operationCollection } = await queryPlatformApi<{ operationCollection: OperationCollectionResult }>(
    SAVED_OPERATIONS,
    { collectionId: collection.id },
  );
  switch (operationCollection.__typename) {
    case "OperationCollection":
      return operationCollection.operations;
    case "PermissionError":
      return null;
    default:
      throw new Error(operationCollection.message);
  }
}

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
  const { data, isLoading, errorView } = usePlatformList(
    fetchSavedOperations,
    [collection],
    "Couldn't load saved operations",
  );
  if (errorView) {
    return errorView;
  }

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
          title={data?.length ? "No matching saved operations" : "No saved operations"}
          actions={
            <ActionPanel>
              <NewOperationAction target={target} />
            </ActionPanel>
          }
        />
      )}
      {data?.map((operation) => (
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
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
