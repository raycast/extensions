import { Kind, visit, type ValueNode } from "graphql/language";
import { parseOperationDocument, parseVariables } from "./operation";
import { fetchCollection, type OperationCollection } from "./operation-collections";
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

type AddResult =
  { __typename: "OperationCollectionEntry"; id: string } | { __typename: "PermissionError" | "ValidationError" };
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

export function checkDraft({ query, variables, operationName }: OperationDraft, name: string) {
  const credentialLiteral = /\b(?:user|service):[\w-]+:[\w.-]+|\bBearer[ \t]+[\w.+/=-]+|\bBasic[ \t]+[\w+/=]{8,}/i;
  if ([name, query, variables].some((text) => credentialLiteral.test(text))) {
    throw new Error(secretWarning);
  }
  const { document, operations } = parseOperationDocument(maskUnquotedPlaceholders(query));
  if (operations.length > 1 && !operations.some((op) => op.name?.value === operationName)) {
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

export async function saveOperation(collection: OperationCollection, name: string, draft: OperationDraft) {
  const current = await fetchCollection(collection);
  if (!current?.permissions.canEditOperations || !current.permissions.canReadOperations) {
    throw new Error("You no longer have access to save in this collection.");
  }
  if (current.isShared !== collection.isShared || current.name !== collection.name) {
    throw new Error("The collection changed. Reopen Save as New Operation and review the destination.");
  }
  if (current.operations.some((op) => op.name.trim().toLowerCase() === name.toLowerCase())) {
    throw new Error("This collection already has an operation with that name. Choose a new name.");
  }
  const { operationCollection } = await mutatePlatformApi<{
    operationCollection: { addOperation: AddResult | null } | null;
  }>(ADD_OPERATION, {
    collectionId: collection.id,
    name,
    input: { body: draft.query, variables: draft.variables.trim() ? draft.variables : undefined },
  });
  const result = operationCollection?.addOperation;
  if (result?.__typename === "PermissionError") throw new Error("GraphOS denied permission to add this operation.");
  if (result?.__typename === "ValidationError")
    throw new Error("GraphOS rejected the operation. Check the name, document, and variables.");
  if (result?.__typename !== "OperationCollectionEntry" || !result.id) throw new Error(UNCONFIRMED_WRITE);
}
