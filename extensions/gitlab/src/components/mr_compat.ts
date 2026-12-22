import { ApolloError } from "@apollo/client";
import { DocumentNode, Kind, SelectionSetNode, visit } from "graphql";
import { getGitLabGQL } from "../common";

type QueryVariant = { query: DocumentNode; localFilters: Set<string> };

// The shared Apollo client targets one instance. Capabilities can differ between connections.
const variants = new Map<DocumentNode, QueryVariant>();

function withField(node: SelectionSetNode, name: string): SelectionSetNode {
  return {
    ...node,
    selections: [...node.selections, { kind: Kind.FIELD, name: { kind: Kind.NAME, value: name } }],
  };
}

function compatibleQuery(query: DocumentNode, error: unknown): QueryVariant {
  if (!(error instanceof ApolloError) || error.networkError) throw error;
  const fields = new Set<string>();
  let omitStatusName = false;
  const localFilters = new Set<string>();
  for (const { message } of error.graphQLErrors) {
    const field =
      /^Field '(closedAt|resolvedDiscussionsCount|resolvableDiscussionsCount)' doesn't exist on type 'MergeRequest'/.exec(
        message,
      );
    const argument =
      /^Field '(?:mergeRequests|authoredMergeRequests|assignedMergeRequests|reviewRequestedMergeRequests)' doesn't accept argument '(search|in|labelName|draft|includeArchived)'/.exec(
        message,
      );
    if (field) fields.add(field[1]);
    else if (message.startsWith("Field 'name' doesn't exist on type 'DetailedStatus'")) omitStatusName = true;
    else if (argument) localFilters.add(argument[1]);
    else if (message.startsWith("IssuableSearchableField isn't a defined input type")) localFilters.add("in");
    else if (!/^Variable \$(search|in|labelName|draft|includeArchived) is declared by \w+ but not used/.test(message))
      throw error;
  }
  if (!fields.size && !localFilters.size && !omitStatusName) throw error;
  // Keep title-only matching when either half of search/in is missing.
  if (localFilters.has("search") || localFilters.has("in")) {
    localFilters.add("search");
    localFilters.add("in");
  }

  const compatible = visit(query, {
    VariableDefinition(node) {
      if (localFilters.has(node.variable.name.value)) return null;
    },
    Argument(node) {
      if (localFilters.has(node.name.value)) return null;
    },
    Field(node) {
      if (fields.has(node.name.value)) return null;
    },
    SelectionSet(node, _key, parent) {
      if (!parent || !("kind" in parent)) return;
      if (parent.kind === Kind.FRAGMENT_DEFINITION && localFilters.has("draft")) {
        return withField(node, "draft");
      }
      if (parent.kind !== Kind.FIELD) return;
      if (parent.name.value === "project" && !parent.arguments?.length && localFilters.has("includeArchived")) {
        return withField(node, "archived");
      }
      if (parent.name.value === "detailedStatus" && omitStatusName) {
        return {
          ...node,
          selections: node.selections.filter(
            (selection) => selection.kind !== Kind.FIELD || selection.name.value !== "name",
          ),
        };
      }
    },
  });
  return { query: compatible, localFilters };
}

export async function queryMergeRequests(document: DocumentNode, variables: Record<string, unknown>) {
  const client = getGitLabGQL().client;
  async function execute({ query, localFilters }: QueryVariant) {
    const supported = { ...variables };
    for (const name of localFilters) delete supported[name];
    const { data } = await client.query({ query, variables: supported });
    return { data, localFilters };
  }

  const known = variants.get(document);
  if (known) return execute(known);
  try {
    return await execute({ query: document, localFilters: new Set() });
  } catch (error) {
    const variant = compatibleQuery(document, error);
    const result = await execute(variant);
    variants.set(document, variant);
    return result;
  }
}
