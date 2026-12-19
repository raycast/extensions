import { Tool } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { call } from "../api";
import { talk } from "../model";
type Input = {
  /** Presentation title as plain text, without the event name or date. */
  title: string;
  /** Local calendar date in YYYY-MM-DD format, without a time or offset. */
  date: string;
  /** Name of the hosting conference or event. Omit if unspecified. */
  eventName?: string;
};
export const confirmation: Tool.Confirmation<Input> = async ({ title, date, eventName }) => ({
  message: "Create this Inalia talk?",
  info: [
    { name: "Title", value: title },
    { name: "Date", value: date },
    { name: "Event", value: eventName },
  ],
});
export default async function tool({ title, date, eventName }: Input) {
  const result = await call(
    "manage_talks",
    {
      action: "create",
      idempotency_key: randomUUID(),
      data: { title, scheduled_at: z.iso.date().parse(date), event_name: eventName },
    },
    false,
  );
  const t = talk.parse(result.talk);
  return { id: t.id, title: t.title, date: t.scheduled_at };
}
