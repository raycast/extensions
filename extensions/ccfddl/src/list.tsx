import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { Deadline } from "./deadlines";
import { areas } from "./filters";
import { AcceptanceHistory } from "./acceptance";
import { Item } from "./types";
import { conferenceDetails } from "./utils";

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export function ConferenceListItem({
  item,
  next,
  isShowingDetail,
  setIsShowingDetail,
  onRefresh,
  followed,
  onToggleFollow,
}: {
  item: Item;
  next?: Deadline;
  isShowingDetail: boolean;
  setIsShowingDetail: (showing: boolean) => void;
  onRefresh: () => void;
  followed?: boolean;
  onToggleFollow: () => Promise<void>;
}) {
  const { edition, website, markdown } = conferenceDetails(item, next);
  const accessories: List.Item.Accessory[] = [];
  if (!isShowingDetail)
    accessories.push({ text: `CCF: ${item.rank.ccf}` }, { text: edition?.place || "Location unknown" });
  if (next)
    accessories.push({
      text: shortDate.format(next.time),
      tooltip: `${next.stage} · ${new Date(next.time).toLocaleString()}`,
    });

  return (
    <List.Item
      keywords={[item.description, item.sub, areas[item.sub] ?? item.sub]}
      icon={followed ? Icon.StarFilled : Icon.Calendar}
      title={item.title}
      subtitle={item.sub}
      accessories={accessories}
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
          <Action.Push
            title="View Acceptance History"
            icon={Icon.BarChart}
            target={<AcceptanceHistory item={item} />}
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
              <List.Item.Detail.Metadata.Label title="Research Area" text={areas[item.sub] ?? item.sub} />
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
