import { Form } from "@raycast/api";
import { getLocalDayKey, getLocalTime } from "./dates";

export function getTaskDeadline(task?: Task) {
  if (!task?.deadlineActive || !task.deadline) {
    return null;
  }

  const [year, month, day] = task.deadline.split("-").map(Number);
  const [hours, minutes] = (task.deadlineTime || "00:00").split(":").map(Number);

  return new Date(year, month - 1, day, hours, minutes);
}

export function getDeadlineFields(deadline: Date | null) {
  if (!deadline) {
    return { deadline: "", deadlineActive: false, deadlineTime: "" };
  }

  return {
    deadline: getLocalDayKey(deadline),
    deadlineActive: true,
    deadlineTime: Form.DatePicker.isFullDay(deadline) ? "" : getLocalTime(deadline),
  };
}

export function getTomorrow() {
  const tomorrow = new Date();

  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);

  return tomorrow;
}
