import {
  Action,
  ActionPanel,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { CaptureDTO, errorMessage, listCaptures } from "../capture-cli";

export default function RecentCaptures() {
  const [captures, setCaptures] = useState<CaptureDTO[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    listCaptures("", 12)
      .then(setCaptures)
      .catch((error) => setError(errorMessage(error)));
  }, []);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={!captures && !error}
      actions={
        <ActionPanel>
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
        subtitle={error}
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
                content={capture.content}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
