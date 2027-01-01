import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { seriesId } from "./followed";
import { Item } from "./types";
import { conferenceDetails } from "./utils";

export function ConferenceListItem({
  item,
  isShowingDetail,
  setIsShowingDetail,
  onRefresh,
  followed,
  onToggleFollow,
}: {
  item: Item;
  isShowingDetail: boolean;
  setIsShowingDetail: (showing: boolean) => void;
  onRefresh: () => void;
  followed?: boolean;
  onToggleFollow: () => Promise<void>;
}) {
  const { edition, website, markdown } = conferenceDetails(item);

  return (
    <List.Item
      key={seriesId(item)}
      icon={followed ? Icon.StarFilled : Icon.Calendar}
      title={item.title}
      subtitle={item.sub}
      accessories={[{ text: `CCF: ${item.rank.ccf}` }, { text: edition?.place || "Location unknown" }]}
      actions={
        <ActionPanel>
          {website && <Action.OpenInBrowser title="Open Conference Website" url={website} />}
          <Action
            title="Refresh Data"
            icon={Icon.RotateClockwise}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={onRefresh}
          />
          <Action
            title="Toggle Detail View"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={() => setIsShowingDetail(!isShowingDetail)}
          />
          {followed !== undefined && (
            <Action
              title={followed ? "Unfollow Conference" : "Follow Conference"}
              icon={followed ? Icon.StarDisabled : Icon.Star}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              onAction={onToggleFollow}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Conference Info"
            content={`${item.title}: ${item.description}`}
            shortcut={{ modifiers: ["cmd"], key: "c" }}
          />
        </ActionPanel>
      }
      detail={
        <List.Item.Detail
          markdown={markdown}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Conference" text={item.title} />
              <List.Item.Detail.Metadata.Label title="Description" text={item.description} />
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Category" text={item.sub} />
              <List.Item.Detail.Metadata.Label title="CCF Rank" text={item.rank.ccf || "N/A"} />
              <List.Item.Detail.Metadata.Label title="CORE Rank" text={item.rank.core || "N/A"} />
              <List.Item.Detail.Metadata.Label title="THCPL Rank" text={item.rank.thcpl || "N/A"} />
            </List.Item.Detail.Metadata>
          }
        />
      }
    />
  );
}
