import { isDeepStrictEqual } from "node:util";
import { Kind, visit, type ValueNode } from "graphql/language";
import { parseOperationDocument, parseVariables } from "./operation";
import {
  fetchCollection,
  fetchSavedOperation,
  type OperationCollection,
  type SavedOperation,
  type OperationSummary,
} from "./operation-collections";
import { changeCollection, requireSuccess, type WriteResult } from "./collection-writes";
import { maskUnquotedPlaceholders } from "./placeholders";
import { mutatePlatformApi, UNCONFIRMED_WRITE } from "./platform-api";

const ADD_OPERATION = /* GraphQL */ `
  mutation AddOperation($collectionId: ID!, $name: String!, $input: OperationCollectionEntryStateInput!) {
    operationCollection(id: $collectionId) {
      addOperation(name: $name, operationInput: $input) {
        __typename
        ... on OperationCollectionEntry {
          id
        }
      }
    }
  }
`;

export type OperationDraft = { graphRef: string; query: string; variables: string; operationName: string };

const credential = /(?:password|passwd|secret|token|api[_-]?key|authorization|cookie|private[_-]?key)$/i;
const secretWarning = "Replace credentials with placeholders such as {{token}} before saving.";

function checkSecret(value: unknown) {
  if (value == null || (typeof value === "string" && /^(?:Bearer |Basic )?\{\{\s*[\w.-]+\s*\}\}$/i.test(value))) return;
  throw new Error(secretWarning);
}

function checkLiteral(value: ValueNode) {
  if (value.kind === Kind.NULL) return;
  if (value.kind !== Kind.STRING) throw new Error(secretWarning);
  checkSecret(value.value);
}

function checkVariables(value: unknown) {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (credential.test(key)) checkSecret(child);
    checkVariables(child);
  }
}

export function checkCredentials(...texts: string[]) {
  const credentialLiteral = /\b(?:user|service):[\w-]+:[\w.-]+|\bBearer[ \t]+[\w.+/=-]+|\bBasic[ \t]+[\w+/=]{8,}/i;
  if (texts.some((text) => credentialLiteral.test(text))) {
    throw new Error(secretWarning);
  }
}

export function checkDraft({ query, variables, operationName }: OperationDraft, name: string, duplicate = false) {
  checkCredentials(name, query, variables);
  const { document, operations } = parseOperationDocument(maskUnquotedPlaceholders(query));
  if (!duplicate && operations.length > 1 && !operations.some((op) => op.name?.value === operationName)) {
    throw new Error("Choose an operation to select its variables before saving.");
  }
  const inputs = parseVariables(maskUnquotedPlaceholders(variables));
  checkVariables(inputs);
  const sensitive = new Set<string>();
  function checkInput({ name, value }: { name: { value: string }; value: ValueNode }) {
    if (!credential.test(name.value)) return;
    if (value.kind === Kind.VARIABLE) {
      const key = value.name.value;
      sensitive.add(key);
      if (Object.hasOwn(inputs, key)) checkSecret(inputs[key]);
    } else checkLiteral(value);
  }
  visit(document, { Argument: checkInput, ObjectField: checkInput });
  for (const op of operations) {
    for (const def of op.variableDefinitions ?? []) {
      const key = def.variable.name.value;
      if (!sensitive.has(key) && !credential.test(key)) continue;
      if (def.defaultValue) checkLiteral(def.defaultValue);
    }
  }
}

async function editableOperations(collection: OperationCollection, operation?: OperationSummary) {
  const current = await fetchCollection(collection);
  if (!current?.permissions.canEditOperations || !current.permissions.canReadOperations) {
    throw new Error("You no longer have access to edit this collection.");
  }
  if (current.isShared !== collection.isShared || current.name !== collection.name) {
    throw new Error("The collection changed. Refresh the list and review the destination.");
  }
  if (operation)
    checkVersion(
      operation,
      current.operations.find((entry) => entry.id === operation.id),
    );
  return current.operations;
}

function checkName(operations: OperationSummary[], name: string, exceptId?: string) {
  if (!name.trim()) throw new Error("Enter an operation name.");
  if (
    operations.some((op) => (!exceptId || op.id !== exceptId) && op.name.trim().toLowerCase() === name.toLowerCase())
  ) {
    throw new Error("This collection already has an operation with that name. Choose a new name.");
  }
}

export async function saveOperation(collection: OperationCollection, name: string, draft: OperationDraft) {
  checkName(await editableOperations(collection), name);
  const { operationCollection } = await mutatePlatformApi<{
    operationCollection: { addOperation: WriteResult } | null;
  }>(ADD_OPERATION, {
    collectionId: collection.id,
    name,
    input: { body: draft.query, variables: draft.variables.trim() ? draft.variables : undefined },
  });
  requireSuccess(operationCollection?.addOperation, "OperationCollectionEntry");
}

const RENAME = /* GraphQL */ `
  mutation RenameOperation($collectionId: ID!, $operationId: ID!, $name: String!) {
    operationCollection(id: $collectionId) {
      operation(id: $operationId) {
        __typename
        ... on OperationCollectionEntryMutation {
          result: updateName(name: $name) {
            __typename
            ... on OperationCollectionEntry {
              id
              lastUpdatedAt
            }
          }
        }
      }
    }
  }
`;
const UPDATE = /* GraphQL */ `
  mutation UpdateOperation($collectionId: ID!, $operationId: ID!, $input: OperationCollectionEntryStateInput!) {
    operationCollection(id: $collectionId) {
      operation(id: $operationId) {
        __typename
        ... on OperationCollectionEntryMutation {
          result: updateValues(operationInput: $input) {
            __typename
            ... on OperationCollectionEntry {
              id
              lastUpdatedAt
            }
          }
        }
      }
    }
  }
`;
const DELETE = /* GraphQL */ `
  mutation DeleteOperation($id: ID!, $operationId: ID!) {
    operationCollection(id: $id) {
      result: deleteOperation(id: $operationId) {
        __typename
        ... on OperationCollection {
          id
        }
      }
    }
  }
`;

type EntryResult =
  | { __typename: "OperationCollectionEntryMutation"; result: WriteResult }
  | { __typename: "PermissionError" | "NotFoundError" };

async function changeEntry(
  mutation: string,
  collectionId: string,
  operationId: string,
  values: Record<string, unknown>,
) {
  const { operationCollection } = await mutatePlatformApi<{
    operationCollection: { operation: EntryResult | null } | null;
  }>(mutation, { collectionId, operationId, ...values });
  const entry = operationCollection?.operation;
  const result = requireSuccess(
    entry?.__typename === "OperationCollectionEntryMutation" ? entry.result : entry,
    "OperationCollectionEntry",
    operationId,
  );
  if (!result.lastUpdatedAt) throw new Error(UNCONFIRMED_WRITE);
  return result.lastUpdatedAt;
}

const stale = "The saved operation changed. Reopen it to review the latest version.";
function checkVersion(previous: OperationSummary, current: OperationSummary | undefined) {
  if (
    !current ||
    current.id !== previous.id ||
    current.name !== previous.name ||
    !current.lastUpdatedAt ||
    current.lastUpdatedAt !== previous.lastUpdatedAt
  )
    throw new Error(stale);
}

export async function renameOperation(collection: OperationCollection, operation: OperationSummary, name: string) {
  const operations = await editableOperations(collection, operation);
  checkName(operations, name, operation.id);
  await changeEntry(RENAME, collection.id, operation.id, { name });
}

export async function deleteOperation(collection: OperationCollection, operation: OperationSummary) {
  await editableOperations(collection, operation);
  await changeCollection(DELETE, collection.id, { operationId: operation.id });
}

export async function updateOperation(saved: SavedOperation, draft: OperationDraft): Promise<SavedOperation> {
  const current = await fetchSavedOperation(saved.collection.id, saved.id);
  if (!current.canEdit) throw new Error("You no longer have permission to edit this operation.");
  checkVersion(saved, current);
  if (
    current.collection.name !== saved.collection.name ||
    current.collection.isShared !== saved.collection.isShared ||
    !isDeepStrictEqual(current.currentOperationRevision, saved.currentOperationRevision)
  )
    throw new Error(stale);
  const input = {
    body: draft.query,
    variables: draft.variables.trim() ? draft.variables : null,
    headers: current.currentOperationRevision.headers,
  };
  const lastUpdatedAt = await changeEntry(UPDATE, saved.collection.id, saved.id, { input });
  return { ...saved, lastUpdatedAt, currentOperationRevision: input };
}
