import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { codeBlock } from "./markdown";
import { usePlatformList } from "./use-platform-list";
import { queryVariant, studioUrl } from "./variant";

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
        launch(id: $id) {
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

const states = {
  LAUNCH_COMPLETED: { title: "Completed", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  LAUNCH_FAILED: { title: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
  LAUNCH_INITIATED: { title: "In progress", icon: { source: Icon.Clock, tintColor: Color.Orange } },
};
type Launch = {
  id: string;
  createdAt: string;
  status: keyof typeof states;
  subgraphChanges: { name: string; type: string }[] | null;
};

async function history(graphRef: string) {
  const { permissions, launchSummaries } = await queryVariant<{
    permissions: { canQueryLaunches: boolean };
    launchSummaries: Launch[] | null;
  }>(LAUNCH_HISTORY, graphRef);
  if (!permissions.canQueryLaunches || !launchSummaries)
    throw new Error("Launch history is not available for this variant.");
  return launchSummaries;
}

export function Launches({ graphRef }: { graphRef: string }) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(history, [graphRef], "Couldn't load launches");
  if (errorView) return errorView;
  const refresh = (
    <Action
      title="Refresh Launches"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => revalidate()}
    />
  );
  return (
    <List
      navigationTitle={graphRef}
      isLoading={isLoading}
      searchBarPlaceholder="Search recent launches by subgraph, status, or ID"
    >
      {data && (
        <List.EmptyView
          title={data.length ? "No matching launches" : "No launches"}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      )}
      {data?.map((launch) => {
        const state = states[launch.status];
        const changes = launch.subgraphChanges?.map((c) => c.name).join(", ");
        return (
          <List.Item
            key={launch.id}
            title={state.title}
            subtitle={changes || launch.id.slice(0, 8)}
            keywords={[launch.id, changes ?? ""]}
            icon={state.icon}
            accessories={[{ date: new Date(launch.createdAt) }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Launch"
                  icon={Icon.List}
                  target={<LaunchDetails graphRef={graphRef} launch={launch} />}
                />
                <Action.CopyToClipboard title="Copy Launch ID" content={launch.id} />
                {refresh}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

type LaunchData = {
  status: Launch["status"];
  isPublished: boolean | null;
  publication: { publishedAt: string } | null;
  build: {
    result:
      | { __typename: "BuildSuccess" }
      | { __typename: "BuildFailure"; errorMessages: { code: string | null; message: string }[] }
      | null;
  } | null;
};

async function launchDetails(graphRef: string, id: string) {
  const { launch } = await queryVariant<{ launch: LaunchData | null }>(LAUNCH_DETAILS, graphRef, { id });
  if (!launch) throw new Error("This launch is no longer available.");
  return launch;
}

function LaunchDetails({ graphRef, launch }: { graphRef: string; launch: Launch }) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    launchDetails,
    [graphRef, launch.id],
    "Couldn't load launch",
  );
  if (errorView) return errorView;
  if (!data) return <Detail isLoading />;
  const build = data.build?.result;
  const errors =
    build?.__typename === "BuildFailure"
      ? build.errorMessages.map(({ code, message }) => [code, message].filter(Boolean).join(": ")).filter(Boolean)
      : [];
  const sections = [`## ${states[data.status].title}`];
  if (errors.length) {
    sections.push("### Build Errors", ...errors.slice(0, 5).map((message) => codeBlock(message)));
    if (errors.length > 5) {
      sections.push(`Showing 5 of ${errors.length} errors. Choose Copy Errors for the full list.`);
    }
  } else if (build?.__typename === "BuildFailure" || data.status === "LAUNCH_FAILED") {
    sections.push(
      build?.__typename === "BuildSuccess"
        ? "Build succeeded. GraphOS did not return details about why the launch failed."
        : "GraphOS did not return error details for this launch.",
    );
  }
  sections.push(new Date(launch.createdAt).toLocaleString());
  if (data.isPublished === true) {
    sections.push(
      data.publication ? `Published ${new Date(data.publication.publishedAt).toLocaleString()}` : "Published",
    );
  } else sections.push(data.isPublished === false ? "Not published" : "Publication status unavailable");
  if (launch.subgraphChanges?.length)
    sections.push(
      "### Subgraph changes",
      codeBlock(launch.subgraphChanges.map((c) => c.type + " · " + c.name).join("\n")),
    );
  return (
    <Detail
      navigationTitle={graphRef}
      markdown={sections.join("\n\n")}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {errors.length > 0 && (
            <Action.CopyToClipboard
              title="Copy Errors"
              content={errors.join("\n\n")}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
          {data.publication && (
            <Action.Push
              title="View Schema Changes"
              icon={Icon.List}
              target={<SchemaChanges graphRef={graphRef} launchId={launch.id} />}
            />
          )}
          <Action.OpenInBrowser title="Open Variant in Studio" url={studioUrl(graphRef)} />
          <Action
            title="Refresh Launch"
            icon={Icon.ArrowClockwise}
            onAction={() => revalidate()}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
        </ActionPanel>
      }
    />
  );
}

type Change = { description: string; code: string; category: string; severity: "FAILURE" | "NOTICE" };
type Publication = { publishedAt: string; diffToPrevious: { changes: Change[] } | null };

async function changes(graphRef: string, id?: string) {
  const variant = await queryVariant<{
    latestPublication?: Publication | null;
    launch?: { publication: Publication | null } | null;
  }>(SCHEMA_CHANGES, graphRef, { id: id ?? "", historical: !!id });
  return (id ? variant.launch?.publication : variant.latestPublication) ?? null;
}

export function SchemaChanges({ graphRef, launchId }: { graphRef: string; launchId?: string }) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    changes,
    [graphRef, launchId],
    "Couldn't load schema changes",
  );
  if (errorView) return errorView;
  const items = data?.diffToPrevious?.changes ?? [];
  const empty = !data
    ? "No published schema"
    : !data.diffToPrevious
      ? "No previous publication to compare"
      : !items.length
        ? "No schema changes"
        : "No matching changes";
  const actions = (
    <ActionPanel>
      <Action
        title="Refresh Changes"
        icon={Icon.ArrowClockwise}
        onAction={() => revalidate()}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      <Action.OpenInBrowser title="Open in Studio" url={studioUrl(graphRef)} />
    </ActionPanel>
  );
  return (
    <List
      isLoading={isLoading}
      navigationTitle={graphRef}
      searchBarPlaceholder="Search changes by description, category, or code"
      isShowingDetail={items.length > 0}
    >
      {data !== undefined && <List.EmptyView title={empty} actions={actions} />}
      {(["FAILURE", "NOTICE"] as const).map((severity) => (
        <List.Section
          key={severity}
          title={severity === "FAILURE" ? "Failures" : "Notices"}
          subtitle={data ? new Date(data.publishedAt).toLocaleString() : undefined}
        >
          {items
            .filter((c) => c.severity === severity)
            .map((c, i) => (
              <List.Item
                key={i}
                title={c.description}
                keywords={[c.code, c.category]}
                icon={severity === "FAILURE" ? Icon.ExclamationMark : Icon.Info}
                detail={<List.Item.Detail markdown={codeBlock(c.description) + "\n\n" + codeBlock(c.code)} />}
                actions={actions}
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
