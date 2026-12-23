import { Tool } from "@raycast/api";
import { startCaffeinate, deviceName, caffeinationReply } from "../utils";

type Input = {
  /**
   * Future date and time to keep the computer awake until, in ISO 8601 format.
   * Include the local UTC offset when known, for example "2026-07-19T17:00:00+01:00".
   */
  dateTime: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Keep your ${deviceName()} awake until ${formatDateTime(parseFutureDate(input.dateTime))}?`,
});

/**
 * Prevents the computer from sleeping until a specific future date and time.
 */
export default async function tool(input: Input) {
  const target = parseFutureDate(input.dateTime);
  const durationSeconds = Math.ceil((target.getTime() - Date.now()) / 1000);

  const { prevention, batteryRefusal } = await startCaffeinate(
    { menubar: true, status: true },
    undefined,
    `-t ${durationSeconds}`,
    { kind: "until", until: target.toISOString() },
  );
  if (batteryRefusal) return { caffeinated: false, message: batteryRefusal };

  return {
    caffeinated: true,
    until: target.toISOString(),
    durationSeconds,
    message: caffeinationReply(`until ${formatDateTime(target)}`, prevention),
  };
}

function parseFutureDate(dateTime: string): Date {
  const target = new Date(dateTime);

  if (!dateTime?.trim() || Number.isNaN(target.getTime())) {
    throw new Error("dateTime must be a valid ISO 8601 date and time");
  }

  if (target.getTime() <= Date.now()) {
    throw new Error("dateTime must be in the future");
  }

  return target;
}

function formatDateTime(date: Date): string {
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
