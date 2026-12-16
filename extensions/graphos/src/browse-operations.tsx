import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { queryPlatformApi } from "./platform-api";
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
  | { __typename: "GraphVariant"; operationCollections: OperationCollection[] }
  | { __typename: "InvalidRefFormat"; message: string }
  | null;

type OperationCollectionResult =
  | { __typename: "OperationCollection"; operations: SavedOperation[] }
  | { __typename: "PermissionError" }
  | { __typename: "NotFoundError" | "ValidationError"; message: string };

async function fetchOperationCollections(graphRef: string): Promise<OperationCollection[]> {
  const { variant } = await queryPlatformApi<{ variant: VariantResult }>(OPERATION_COLLECTIONS, { graphRef });
  if (!variant) {
    throw new Error(`Can't find or access ${graphRef}.`);
  }
  if (variant.__typename === "InvalidRefFormat") {
    throw new Error(variant.message);
  }
  return variant.operationCollections;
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

export function BrowseOperations({ graphRef }: { graphRef: string }) {
  const { data, isLoading, errorView } = usePlatformList(
    fetchOperationCollections,
    [graphRef],
    "Couldn't load operation collections",
  );
  if (errorView) {
    return errorView;
  }

  return (
    <List navigationTitle={graphRef} isLoading={isLoading} searchBarPlaceholder="Search operation collections">
      <List.EmptyView
        icon={Icon.Folder}
        title={data?.length ? "No matching operation collections" : "No operation collections"}
      />
      {[false, true].map((isShared) => {
        const title = isShared ? "Shared" : "Personal";
        return (
          <List.Section key={title} title={title}>
            {data
              ?.filter((collection) => collection.isShared === isShared)
              .map((collection) => (
                <OperationCollectionItem key={collection.id} collection={collection} />
              ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function OperationCollectionItem({ collection }: { collection: OperationCollection }) {
  return (
    <List.Item
      title={collection.name}
      icon={collection.permissions.canReadOperations ? Icon.Folder : Icon.Lock}
      actions={
        <ActionPanel>
          <Action.Push
            title="View Saved Operations"
            icon={Icon.List}
            target={<SavedOperations collection={collection} />}
          />
        </ActionPanel>
      }
    />
  );
}

function SavedOperations({ collection }: { collection: OperationCollection }) {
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
        />
      )}
      {data?.map((operation) => (
        <List.Item key={operation.id} title={operation.name} icon={Icon.Code} />
      ))}
    </List>
  );
}
