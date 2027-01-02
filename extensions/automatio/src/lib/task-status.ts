import { Color, Icon, type Image } from "@raycast/api";
import { BASE_URL, type TaskStatus } from "./client";

export const STATUS: Record<TaskStatus, { label: string; icon: Image.ImageLike; color: Color }> = {
  running: { label: "Running", icon: { source: Icon.CircleProgress50, tintColor: Color.Blue }, color: Color.Blue },
  awaiting_input: {
    label: "Needs an Answer",
    icon: { source: Icon.QuestionMarkCircle, tintColor: Color.Orange },
    color: Color.Orange,
  },
  completed: { label: "Completed", icon: { source: Icon.CheckCircle, tintColor: Color.Green }, color: Color.Green },
  failed: { label: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red }, color: Color.Red },
  cancelled: {
    label: "Stopped",
    icon: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
    color: Color.SecondaryText,
  },
};

export function taskUrl(jobId: string): string {
  return `${BASE_URL}/chat/${encodeURIComponent(jobId)}`;
}
