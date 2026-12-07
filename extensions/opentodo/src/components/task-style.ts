import { Color, Icon } from "@raycast/api";

export const priorityNames = ["Highest", "High", "Medium", "Normal"];
export function priorityIcon(priority: number) {
  return {
    source: priority < 4 ? Icon.Flag : Icon.Circle,
    tintColor:
      [Color.Red, Color.Orange, Color.Blue, Color.SecondaryText][
        priority - 1
      ] ?? Color.SecondaryText,
  };
}
