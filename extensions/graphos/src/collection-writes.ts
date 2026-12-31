import { fetchOperationCollections, type OperationCollection } from "./operation-collections";
import { mutatePlatformApi, UNCONFIRMED_WRITE } from "./platform-api";

const CREATE = /* GraphQL */ `
  mutation CreateCollection($graphRef: ID!, $name: String!, $description: String, $shared: Boolean!) {
    result: createOperationCollection(
      variantRefs: [$graphRef]
      name: $name
      description: $description
      isShared: $shared
      isSandbox: false
    ) {
      __typename
      ... on OperationCollection {
        id
      }
    }
  }
`;

const RENAME = /* GraphQL */ `
  mutation RenameCollection($id: ID!, $name: String!) {
    operationCollection(id: $id) {
      result: updateName(name: $name) {
        __typename
        ... on OperationCollection {
          id
        }
      }
    }
  }
`;

const DESCRIBE = /* GraphQL */ `
  mutation DescribeCollection($id: ID!, $description: String!) {
    operationCollection(id: $id) {
      result: updateDescription(description: $description) {
        __typename
        ... on OperationCollection {
          id
        }
      }
    }
  }
`;

const FAVORITE = /* GraphQL */ `
  mutation FavoriteCollection($id: ID!, $favorite: Boolean!) {
    operationCollection(id: $id) {
      result: updateIsFavorite(isFavorite: $favorite) {
        __typename
        ... on OperationCollection {
          id
        }
      }
    }
  }
`;

type WriteError = { __typename: "PermissionError" | "ValidationError" | "NotFoundError" };
export type WriteResult =
  | { __typename: "OperationCollection" | "OperationCollectionEntry"; id: string; lastUpdatedAt?: string }
  | WriteError
  | null;

export function requireSuccess(
  result: WriteResult | undefined,
  expectedType: "OperationCollection" | "OperationCollectionEntry",
  expectedId?: string,
) {
  if (result?.__typename === "PermissionError") throw new Error("GraphOS denied permission to make this change.");
  if (result?.__typename === "ValidationError") throw new Error("GraphOS rejected the change. Check your input.");
  if (result?.__typename === "NotFoundError") throw new Error("This item is no longer available. Refresh the list.");
  if (result?.__typename !== expectedType || !result.id || (expectedId && result.id !== expectedId))
    throw new Error(UNCONFIRMED_WRITE);
  return result;
}

export async function changeCollection(mutation: string, id: string, variables: Record<string, unknown>) {
  const { operationCollection } = await mutatePlatformApi<{ operationCollection: { result: WriteResult } | null }>(
    mutation,
    { id, ...variables },
  );
  requireSuccess(operationCollection?.result, "OperationCollection", id);
}

export type CollectionChange =
  | { type: "create"; name: string; description: string; shared: boolean }
  | { type: "rename"; collection: OperationCollection; name: string }
  | { type: "describe"; collection: OperationCollection; description: string }
  | { type: "favorite"; collection: OperationCollection };

export async function writeCollection(graphRef: string, change: CollectionChange) {
  const { permissions, operationCollections } = await fetchOperationCollections(graphRef);
  if ("name" in change) {
    const key = change.name.trim().toLowerCase();
    if (!key) throw new Error("Enter a collection name.");
    if (
      operationCollections.some(
        (c) => c.name.trim().toLowerCase() === key && (change.type === "create" || c.id !== change.collection.id),
      )
    )
      throw new Error("Choose a different collection name.");
  }
  if (change.type === "create") {
    if (!permissions.canCreateCollectionInVariant || (change.shared && !permissions.canShareCollectionInVariant))
      throw new Error("You don't have permission to create this collection.");
    const { result } = await mutatePlatformApi<{ result: WriteResult }>(CREATE, {
      graphRef,
      name: change.name,
      description: change.description || undefined,
      shared: change.shared,
    });
    requireSuccess(result, "OperationCollection");
    return;
  }
  const previous = change.collection;
  const current = operationCollections.find((c) => c.id === previous.id);
  if (
    !current ||
    current.name !== previous.name ||
    current.isShared !== previous.isShared ||
    (change.type === "describe" && current.description !== previous.description)
  )
    throw new Error("The collection changed. Refresh the list and review it again.");
  if (change.type === "favorite") {
    if (current.isFavorite === previous.isFavorite)
      await changeCollection(FAVORITE, current.id, { favorite: !previous.isFavorite });
    return;
  }
  if (!current.permissions.canManage) throw new Error("You no longer have permission to manage this collection.");
  if (change.type === "rename") await changeCollection(RENAME, current.id, { name: change.name });
  else await changeCollection(DESCRIBE, current.id, { description: change.description });
}
