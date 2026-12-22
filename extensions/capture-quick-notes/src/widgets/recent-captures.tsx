import {
  Action,
  ActionPanel,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listCaptures } from "../capture-cli";

export default function RecentCaptures() {
  const {
    data: captures,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(listCaptures, ["", 12]);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error ? <Action title="Retry" onAction={revalidate} /> : null}
          <Action
            title="Add Capture"
            onAction={() =>
              launchCommand({
                name: "add-capture",
                type: LaunchType.UserInitiated,
              })
            }
          />
          <Action
            title="Search Captures"
            onAction={() =>
              launchCommand({
                name: "search-captures",
                type: LaunchType.UserInitiated,
              })
            }
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Could not load captures" : "No captures yet"}
        subtitle={error?.message}
      />
      {captures?.map((capture) => (
        <Widget.List.Item
          key={capture.id}
          id={capture.id}
          title={
            capture.content ||
            capture.urls[0] ||
            capture.phoneNumbers?.[0] ||
            "Untitled Capture"
          }
          subtitle={capture.listName ?? "Inbox"}
          actions={
            <ActionPanel>
              <Action.Open
                title="Open in Capture"
                target={capture.deepLinkURL}
              />
              <Action.CopyToClipboard
                title="Copy Content"
                content={
                  capture.content ||
                  capture.urls[0] ||
                  capture.phoneNumbers?.join("\n") ||
                  ""
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
