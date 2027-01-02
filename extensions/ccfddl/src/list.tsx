import { Action, ActionPanel, Color, Icon, List, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { AcceptanceHistory } from "./acceptance";
import { Deadline } from "./deadlines";
import { areas } from "./filters";
import { Item } from "./types";
import { conferenceDetails, deadlineStyle } from "./utils";

const { Label, Link, Separator, TagList } = List.Item.Detail.Metadata;

function announced(value: string) {
  return !!value && !/^(TBD|TBA)$/i.test(value);
}

async function openSource(url: string) {
  try {
    await open(url);
  } catch {
    await showFailureToast("Raycast could not open the acceptance statistics source.", {
      title: "Could not open source",
    });
  }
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
  acceptanceHistory: AcceptanceHistory;
  isShowingDetail: boolean;
  setIsShowingDetail: (showing: boolean) => void;
  onRefresh: () => void;
  followed?: boolean;
  onToggleFollow: () => Promise<void>;
}) {
  const { edition, website, title } = conferenceDetails(item, next);
  const area = areas[item.sub];
  const areaIcon = area?.icon ?? Icon.Book;
  const deadline = next && deadlineStyle(next);
  const { years, status } = acceptanceHistory;
  const accessories: List.Item.Accessory[] = [];
  if (!isShowingDetail)
    accessories.push(
      { text: `CCF: ${item.rank.ccf}` },
      { text: announced(edition.place) ? edition.place : "Location unknown" },
    );
  if (deadline) accessories.push(deadline.accessory);

  return (
    <List.Item
      keywords={[item.description, item.sub, area?.name ?? item.sub]}
      icon={followed ? { source: Icon.StarFilled, tintColor: Color.Yellow } : areaIcon}
      title={{ value: item.title, tooltip: item.description }}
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
          metadata={
            <List.Item.Detail.Metadata>
              {website ? (
                <Link title="🌐  Conference Website" text={title} target={website} />
              ) : (
                <Label title="🌐  Conference" text={title} />
              )}
              {deadline ? (
                <Label
                  title={`⏰  ${next.stage} Deadline (Local)`}
                  text={{ value: deadline.time, color: deadline.color }}
                />
              ) : (
                <Label title="⏰  Deadline" text="No upcoming deadline" />
              )}
              <TagList title="🏅  Rankings">
                <TagList.Item text={`CCF ${item.rank.ccf || "N/A"}`} color={Color.Blue} />
                <TagList.Item text={`CORE ${item.rank.core || "N/A"}`} color={Color.Purple} />
                <TagList.Item text={`THCPL ${item.rank.thcpl || "N/A"}`} color={Color.SecondaryText} />
              </TagList>
              <Separator />
              {announced(edition.date) && <Label title="🗓️  Dates" text={edition.date} />}
              {announced(edition.place) && <Label title="📍  Location" text={edition.place} />}
              <Label title="🧭  Area" text={area?.name ?? item.sub} />
              <Label title="📖  Full Name" text={item.description} />
              <Separator />
              <Label
                title="📊  Acceptance History"
                text={years.length ? "Accepted / Submitted  ·  Rate" : status || "No reported data"}
              />
              {years.length > 0 && !!status && <Label title="ℹ️  Statistics" text={status} />}
              {years.map(({ year, source, counts, rate }) => (
                <TagList key={year} title={year}>
                  <TagList.Item
                    text={counts}
                    color={source ? Color.Blue : undefined}
                    onAction={source ? () => openSource(source) : undefined}
                  />
                  <TagList.Item text={rate} color={Color.Green} />
                </TagList>
              ))}
            </List.Item.Detail.Metadata>
          }
        />
      }
    />
  );
}
