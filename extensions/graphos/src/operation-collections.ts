import type { OperationHeader } from "./operation";
import { queryPlatformApi } from "./platform-api";
import { queryVariant } from "./variant";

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
        permissions {
          canCreateCollectionInVariant
          canShareCollectionInVariant
        }
        operationCollections {
          id
          name
          isShared
          description
          isFavorite
          permissions {
            canManage
            canReadOperations
            canEditOperations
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
        id
        name
        isShared
        description
        isFavorite
        permissions {
          canManage
          canReadOperations
          canEditOperations
        }
        operations {
          id
          name
          lastUpdatedAt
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

export type CollectionIdentity = {
  id: string;
  name: string;
  isShared: boolean;
};
export type OperationCollection = CollectionIdentity & {
  description: string | null;
  isFavorite: boolean;
  permissions: { canReadOperations: boolean; canEditOperations: boolean; canManage: boolean };
};

export type OperationSummary = { id: string; name: string; lastUpdatedAt: string };

type CollectionDetails = OperationCollection & {
  __typename: "OperationCollection";
  operations: OperationSummary[];
};

type OperationCollectionResult =
  | CollectionDetails
  | { __typename: "PermissionError" }
  | { __typename: "NotFoundError" | "ValidationError"; message: string };

export function fetchOperationCollections(graphRef: string) {
  return queryVariant<{
    url: string | null;
    permissions: { canCreateCollectionInVariant: boolean; canShareCollectionInVariant: boolean };
    operationCollections: OperationCollection[];
  }>(OPERATION_COLLECTIONS, graphRef);
}

export async function fetchCollection(collection: OperationCollection) {
  if (!collection.permissions.canReadOperations) return null;
  const { operationCollection } = await queryPlatformApi<{ operationCollection: OperationCollectionResult }>(
    SAVED_OPERATIONS,
    { collectionId: collection.id },
  );
  switch (operationCollection.__typename) {
    case "OperationCollection":
      return operationCollection.permissions.canReadOperations ? operationCollection : null;
    case "PermissionError":
      return null;
    default:
      throw new Error(operationCollection.message);
  }
}

const SAVED_OPERATION = /* GraphQL */ `
  query SavedOperation($collectionId: ID!, $operationId: ID!) {
    me {
      __typename
    }
    operationCollection(id: $collectionId) {
      __typename
      ... on OperationCollection {
        id
        name
        isShared
        permissions {
          canReadOperations
          canEditOperations
        }
        operation(id: $operationId) {
          __typename
          ... on OperationCollectionEntry {
            id
            name
            lastUpdatedAt
            currentOperationRevision {
              body
              variables
              headers {
                name
                value
              }
            }
          }
          ... on NotFoundError {
            message
          }
        }
      }
      ... on PermissionError {
        message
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

type Entry = OperationSummary & {
  __typename: "OperationCollectionEntry";
  currentOperationRevision: {
    body: string;
    variables: string | null;
    headers: OperationHeader[] | null;
  };
};

type SavedOperationData = {
  operationCollection:
    | (CollectionIdentity & {
        permissions: { canReadOperations: boolean; canEditOperations: boolean };
        __typename: "OperationCollection";
        operation: Entry | { __typename: "NotFoundError"; message: string } | null;
      })
    | { __typename: "NotFoundError" | "PermissionError" | "ValidationError"; message: string };
};

export type SavedOperation = Entry & { collection: CollectionIdentity; canEdit: boolean };

export async function fetchSavedOperation(collectionId: string, operationId: string): Promise<SavedOperation> {
  const { operationCollection } = await queryPlatformApi<SavedOperationData>(SAVED_OPERATION, {
    collectionId,
    operationId,
  });
  if (operationCollection.__typename !== "OperationCollection") {
    throw new Error(operationCollection.message);
  }
  const { operation } = operationCollection;
  if (!operation) {
    throw new Error("This saved operation is no longer available.");
  }
  if (operation.__typename === "NotFoundError") {
    throw new Error(operation.message);
  }
  const { id, name, isShared, permissions } = operationCollection;
  if (!permissions.canReadOperations) throw new Error("You no longer have access to this operation.");
  return { ...operation, collection: { id, name, isShared }, canEdit: permissions.canEditOperations };
}

export function collectionLabel(collection: CollectionIdentity) {
  return `${collection.isShared ? "Shared" : "Personal"} · ${collection.name}`;
}
