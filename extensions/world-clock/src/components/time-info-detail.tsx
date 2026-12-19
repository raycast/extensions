import { environment, List } from "@raycast/api";
import { CurrentTime, Timezone } from "../types/types";
import { buildDayAndNightIcon, formatMenubarDate, isEmpty } from "../utils/common-utils";
import fileUrl from "file-url";
import { showClock } from "../types/preferences";
import { City } from "../utils/city-timezones";

export function TimeInfoDetail(props: { currentTime: CurrentTime; timezone?: Timezone; city?: City }) {
  const { timezone, city, currentTime } = props;
  return (
    <List.Item.Detail
      markdown={
        showClock
          ? `<img src="${fileUrl(
              `${environment.assetsPath}/${
                environment.appearance === "light" ? "clock-icons" : "clock-icons@dark"
              }/${new Date(currentTime.dateTime).getHours()}.svg`,
            )}" alt="${currentTime.timeZone}" height="180" />`
          : undefined
      }
      metadata={
        <List.Item.Detail.Metadata>
          {!isEmpty(timezone?.memo) && (
            <>
              <List.Item.Detail.Metadata.Label title="Memo" icon={timezone?.memoIcon} text={timezone?.memo} />
              <List.Item.Detail.Metadata.Separator />
            </>
          )}
          {city && <List.Item.Detail.Metadata.Label title="City" text={`${city.name}, ${city.region}`} />}
          <List.Item.Detail.Metadata.Label
            title="Timezone"
            icon={{
              source: {
                light: buildDayAndNightIcon(currentTime.dateTime, true),
                dark: buildDayAndNightIcon(currentTime.dateTime, false),
              },
            }}
            text={currentTime.timeZone}
          />
          <List.Item.Detail.Metadata.Label title="Date Time" text={formatMenubarDate(new Date(currentTime.dateTime))} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
