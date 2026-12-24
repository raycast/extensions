import { getVariableValues } from "graphql/execution";
import { Kind, parse, print } from "graphql/language";
import { buildSchema, getOperationAST } from "graphql/utilities";
import { validate } from "graphql/validation";
import { parseVariables } from "./operation";

export function validateOperation(
  schema: string,
  operation: string,
  input?: { variables: string; operationName?: string },
) {
  const published = buildSchema(schema, { noLocation: true });
  const document = parse(operation);
  const errors = validate(published, document);
  if (errors.length || !input) return errors;

  const selected = getOperationAST(document, input.operationName || undefined);
  if (!selected) throw new Error("Choose an operation to validate.");
  const result = getVariableValues(published, selected.variableDefinitions ?? [], parseVariables(input.variables), {
    maxErrors: 1,
  });
  const failure = result.errors?.[0];
  if (failure) {
    // GraphQL's raw coercion errors include input values, which may contain secrets.
    const node = failure.nodes?.[0];
    if (node?.kind === Kind.VARIABLE_DEFINITION) {
      throw new Error(`Check $${node.variable.name.value}. Expected ${print(node.type)}.`);
    }
    throw new Error("Check the variables for the selected operation.");
  }
  return errors;
}
