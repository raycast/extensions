import { queryVariant } from "./variant";

const LAUNCH_HISTORY = /* GraphQL */ `
  query LaunchHistory($graphRef: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        permissions {
          canQueryLaunches
        }
        launchSummaries(limit: 25, offset: 0, orderBy: CREATED_DESC) {
          id
          status
          createdAt
          subgraphChanges {
            name
            type
          }
        }
      }
    }
  }
`;
const LAUNCH_DETAILS = /* GraphQL */ `
  query LaunchDetails($graphRef: ID!, $id: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        permissions {
          canQueryLaunches
        }
        launch(id: $id) {
          id
          createdAt
          subgraphChanges {
            name
            type
          }
          isPublished
          status
          publication {
            publishedAt
          }
          build {
            result {
              __typename
              ... on BuildFailure {
                errorMessages {
                  code
                  message
                }
              }
            }
          }
        }
      }
    }
  }
`;
const SCHEMA_CHANGES = /* GraphQL */ `
  query SchemaChanges($graphRef: ID!, $id: ID!, $historical: Boolean!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        latestPublication @skip(if: $historical) {
          ...Changes
        }
        launch(id: $id) @include(if: $historical) {
          publication {
            ...Changes
          }
        }
      }
    }
  }
  fragment Changes on SchemaPublication {
    publishedAt
    diffToPrevious {
      changes {
        severity
        category
        description
        code
      }
    }
  }
`;

type Launch = {
  id: string;
  createdAt: string;
  status: "LAUNCH_COMPLETED" | "LAUNCH_FAILED" | "LAUNCH_INITIATED";
  subgraphChanges: { name: string; type: string }[] | null;
};

export async function history(graphRef: string) {
  const { permissions, launchSummaries } = await queryVariant<{
    permissions: { canQueryLaunches: boolean };
    launchSummaries: Launch[] | null;
  }>(LAUNCH_HISTORY, graphRef);
  if (!permissions.canQueryLaunches || !launchSummaries)
    throw new Error("Launch history is not available for this variant.");
  return launchSummaries;
}

type LaunchData = Launch & {
  isPublished: boolean | null;
  publication: { publishedAt: string } | null;
  build: {
    result:
      | { __typename: "BuildSuccess" }
      | { __typename: "BuildFailure"; errorMessages: { code: string | null; message: string }[] }
      | null;
  } | null;
};

export async function launchDetails(graphRef: string, id: string) {
  const { permissions, launch } = await queryVariant<{
    permissions: { canQueryLaunches: boolean };
    launch: LaunchData | null;
  }>(LAUNCH_DETAILS, graphRef, { id });
  if (!permissions.canQueryLaunches) throw new Error("Launch history is not available for this variant.");
  if (!launch) throw new Error("This launch is no longer available.");
  return launch;
}

type Change = { description: string; code: string; category: string; severity: "FAILURE" | "NOTICE" };
type Publication = { publishedAt: string; diffToPrevious: { changes: Change[] } | null };

export async function changes(graphRef: string, id?: string) {
  const variant = await queryVariant<{
    latestPublication?: Publication | null;
    launch?: { publication: Publication | null } | null;
  }>(SCHEMA_CHANGES, graphRef, { id: id ?? "", historical: !!id });
  return (id ? variant.launch?.publication : variant.latestPublication) ?? null;
}
