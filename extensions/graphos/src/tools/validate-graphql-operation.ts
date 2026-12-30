import { GraphQLError } from "graphql/error";
import { excerpt, preview, requirePublishedSchema } from "../ai-results";
import { withExistingGraphOSSignIn } from "../platform-api";
import { validateOperation } from "../validate-operation";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** GraphQL operation document, without Markdown fences, variables JSON, or headers. */
  operation: string;
};

/** Check a GraphQL operation document against the published schema without executing it or checking variable values. */
export default function tool({ graphRef, operation }: Input) {
  return withExistingGraphOSSignIn(async () => {
    if (!operation.trim()) throw new Error("Enter a GraphQL operation to validate.");
    if (operation.length > 30_000) throw new Error("Use Explore Graphs to validate documents over 30,000 characters.");
    const { document, hash } = await requirePublishedSchema(graphRef);
    let errors;
    try {
      errors = validateOperation(document, operation);
    } catch (error) {
      if (!(error instanceof GraphQLError)) throw error;
      errors = [error];
    }
    return {
      graphRef,
      schemaHash: hash,
      valid: errors.length === 0,
      executed: false,
      checkedVariableValues: false,
      diagnostics: excerpt(errors, 10, ({ message, locations }) => ({ message: preview(message), locations })),
    };
  });
}
