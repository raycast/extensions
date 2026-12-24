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
        operationCollections {
          id
          name
          isShared
          permissions {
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
        name
        isShared
        permissions {
          canReadOperations
          canEditOperations
        }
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

export type OperationCollection = {
  id: string;
  name: string;
  isShared: boolean;
  permissions: { canReadOperations: boolean; canEditOperations: boolean };
};

type CollectionDetails = Omit<OperationCollection, "id"> & {
  __typename: "OperationCollection";
  operations: { id: string; name: string }[];
};

type OperationCollectionResult =
  | CollectionDetails
  | { __typename: "PermissionError" }
  | { __typename: "NotFoundError" | "ValidationError"; message: string };

export function fetchOperationCollections(graphRef: string) {
  return queryVariant<{ url: string | null; operationCollections: OperationCollection[] }>(
    OPERATION_COLLECTIONS,
    graphRef,
  );
}

export async function fetchCollection(collection: OperationCollection) {
  if (!collection.permissions.canReadOperations) return null;
  const { operationCollection } = await queryPlatformApi<{ operationCollection: OperationCollectionResult }>(
    SAVED_OPERATIONS,
    { collectionId: collection.id },
  );
  switch (operationCollection.__typename) {
    case "OperationCollection":
      return operationCollection;
    case "PermissionError":
      return null;
    default:
      throw new Error(operationCollection.message);
  }
}
