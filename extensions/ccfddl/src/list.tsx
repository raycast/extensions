import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { Deadline } from "./deadlines";
import { areas } from "./filters";
import { Item } from "./types";
import { conferenceDetails, localDeadline } from "./utils";

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const day = 24 * 60 * 60 * 1000;

function deadlineAccessory(next: Deadline): List.Item.Accessory {
  const remaining = next.time - Date.now();
  const value = shortDate.format(next.time);
  const tooltip = `${next.stage} · ${localDeadline.format(next.time)}`;
  if (remaining <= 7 * day) {
    return { tag: { value, color: remaining <= day ? Color.Red : Color.Orange }, tooltip };
  }
  return { text: { value, color: Color.Blue }, tooltip };
}

export function ConferenceListItem({
  item,
  next,
  acceptanceHistory,
  isShowingDetail,
  setIsShowingDetail,
  onRefresh,
  followed,
  onToggleFollow,
}: {
  item: Item;
  next?: Deadline;
  acceptanceHistory: string;
  isShowingDetail: boolean;
  setIsShowingDetail: (showing: boolean) => void;
  onRefresh: () => void;
  followed?: boolean;
  onToggleFollow: () => Promise<void>;
}) {
  const { edition, website, markdown } = conferenceDetails(item, next);
  const area = areas[item.sub] ?? item.sub;
  const description = [item.description, `Area · ${area}`].filter(Boolean).join("  \n");
  const accessories: List.Item.Accessory[] = [];
  if (!isShowingDetail)
    accessories.push({ text: `CCF: ${item.rank.ccf}` }, { text: edition?.place || "Location unknown" });
  if (next) accessories.push(deadlineAccessory(next));

  return (
    <List.Item
      keywords={[item.description, item.sub, area]}
      icon={
        followed
          ? { source: Icon.StarFilled, tintColor: Color.Yellow }
          : { source: Icon.Calendar, tintColor: next ? Color.PrimaryText : Color.SecondaryText }
      }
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
        </ActionPanel>
      }
      detail={
        <List.Item.Detail
          markdown={`${markdown}\n\n${description}\n\n${acceptanceHistory}`}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.TagList title="Rankings">
                <List.Item.Detail.Metadata.TagList.Item text={`CCF ${item.rank.ccf || "N/A"}`} color={Color.Blue} />
                <List.Item.Detail.Metadata.TagList.Item text={`CORE ${item.rank.core || "N/A"}`} />
                <List.Item.Detail.Metadata.TagList.Item text={`THCPL ${item.rank.thcpl || "N/A"}`} />
              </List.Item.Detail.Metadata.TagList>
            </List.Item.Detail.Metadata>
          }
        />
      }
    />
  );
}
