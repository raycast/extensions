import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { codeBlock } from "./markdown";
import { usePlatformList } from "./use-platform-list";
import { changes, history, launchDetails } from "./launch-data";
import { studioUrl } from "./variant";

const states = {
  LAUNCH_COMPLETED: { title: "Completed", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  LAUNCH_FAILED: { title: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
  LAUNCH_INITIATED: { title: "In progress", icon: { source: Icon.Clock, tintColor: Color.Orange } },
};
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
                  target={<LaunchDetails graphRef={graphRef} launchId={launch.id} navigationTitle={graphRef} />}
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

export function LaunchDetails({
  graphRef,
  launchId,
  navigationTitle,
}: {
  graphRef: string;
  launchId: string;
  navigationTitle?: string;
}) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    launchDetails,
    [graphRef, launchId],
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
  if (!navigationTitle) sections.push(codeBlock(graphRef));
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
  sections.push(new Date(data.createdAt).toLocaleString());
  if (data.isPublished === true) {
    sections.push(
      data.publication ? `Published ${new Date(data.publication.publishedAt).toLocaleString()}` : "Published",
    );
  } else sections.push(data.isPublished === false ? "Not published" : "Publication status unavailable");
  if (data.subgraphChanges?.length)
    sections.push(
      "### Subgraph changes",
      codeBlock(data.subgraphChanges.map((c) => c.type + " · " + c.name).join("\n")),
    );
  return (
    <Detail
      navigationTitle={navigationTitle}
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
              target={<SchemaChanges graphRef={graphRef} launchId={launchId} />}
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
