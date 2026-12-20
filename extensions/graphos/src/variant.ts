import { queryPlatformApi } from "./platform-api";

export function splitRef(ref: string) {
  const at = ref.indexOf("@");
  return { graphId: ref.slice(0, at), variant: ref.slice(at + 1) };
}

export function studioUrl(ref: string, page: "home" | "explorer" = "home") {
  const { graphId, variant } = splitRef(ref);
  return `https://studio.apollographql.com/graph/${encodeURIComponent(graphId)}/variant/${encodeURIComponent(variant)}/${page}`;
}

export async function queryVariant<T>(query: string, graphRef: string, variables?: Record<string, unknown>) {
  type Result = ({ __typename: "GraphVariant" } & T) | { __typename: "InvalidRefFormat"; message: string } | null;
  const { variant } = await queryPlatformApi<{ variant: Result }>(query, { graphRef, ...variables });
  if (!variant) throw new Error(`Can't find or access ${graphRef}.`);
  if (variant.__typename === "InvalidRefFormat") throw new Error(variant.message);
  return variant;
}

const PUBLISHED_SCHEMA = /* GraphQL */ `
  query PublishedSchema($graphRef: ID!) {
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
          canQuerySchemas
        }
        latestPublication {
          schema {
            hash
            document
          }
        }
      }
    }
  }
`;

export async function publishedSchema(ref: string) {
  const { url, permissions, latestPublication } = await queryVariant<{
    url: string | null;
    permissions: { canQuerySchemas: boolean };
    latestPublication: { schema: { hash: string; document: string } } | null;
  }>(PUBLISHED_SCHEMA, ref);
  if (!permissions.canQuerySchemas) throw new Error(`You don't have permission to read the schema for ${ref}.`);
  return latestPublication ? { ...latestPublication.schema, endpoint: url ?? "" } : null;
}
