import { Action, ActionPanel, Icon } from "@raycast/api";
import { CurrentTime, Timezone } from "../types/types";
import { ActionToggleDetails } from "./action-toggle-details";
import { ActionOpenCommandPreferences } from "./action-open-command-preferences";
import { ActionTimeInfo } from "./action-time-info";
import { ActionSwitchView } from "./action-switch-view";
import { useViewOptions } from "../hooks/useViewOptions";
import { addTimeZones, calculateDateTimeByTimezone } from "../utils/common-utils";
import { MutatePromise } from "@raycast/utils";

export function ActionOnTimezone(props: {
  currentTime: CurrentTime;
  starTimezones: Timezone[];
  timezone: string;
  alias?: string;
  mutate: () => Promise<void>;
  showDetail: boolean;
  showDetailMutate: MutatePromise<boolean | undefined, boolean | undefined> | undefined;
}) {
  const { currentTime, starTimezones, timezone, alias, mutate, showDetail, showDetailMutate } = props;
  const { layout } = useViewOptions();
  return (
    <ActionPanel>
      <ActionTimeInfo currentTime={currentTime} />
      <Action
        icon={Icon.Star}
        title={"Star Timezone"}
        shortcut={{ modifiers: ["cmd"], key: "s" }}
        onAction={async () => {
          await addTimeZones(starTimezones, { timezone, alias, ...calculateDateTimeByTimezone(timezone) });
          await mutate();
        }}
      />
      {layout === "List" && <ActionToggleDetails showDetail={showDetail} showDetailMutate={showDetailMutate} />}
      <ActionSwitchView />
      <ActionOpenCommandPreferences command={true} extension={true} />
    </ActionPanel>
  );
}
