import { parse } from "graphql/language";
import { buildSchema } from "graphql/utilities";
import { validate } from "graphql/validation";

export function validateOperation(schema: string, operation: string) {
  return validate(buildSchema(schema, { noLocation: true }), parse(operation));
}
