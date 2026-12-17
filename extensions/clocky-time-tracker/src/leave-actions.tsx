import { Action, ActionPanel, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setLeave } from "./storage";
import { DayType } from "./types";

const options: DayType[] = ["Vacation", "Public Holiday", "Sick Day", "Time Off in Lieu", "Regular Workday"];

export function LeaveActions({
  date,
  current,
  refresh,
}: {
  date: string;
  current?: DayType;
  refresh: () => Promise<void>;
}) {
  const change = async (leave?: DayType) => {
    try {
      await setLeave(date, leave);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save day type" });
      return;
    }
    await refresh();
  };
  return (
    <ActionPanel.Submenu title="Set Day Type" icon={Icon.Calendar}>
      {options.map((leave) => (
        <Action
          key={leave}
          title={leave}
          icon={leave === current ? Icon.Check : Icon.Calendar}
          onAction={() => change(leave)}
        />
      ))}
      {current ? <Action title="Clear Day Type" icon={Icon.XMarkCircle} onAction={() => change()} /> : null}
    </ActionPanel.Submenu>
  );
}
