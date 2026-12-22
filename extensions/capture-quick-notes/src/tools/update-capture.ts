import { updateCapture } from "../capture-cli";

type Input = {
  /** The id of the capture to update, as returned by the get-captures tool. */
  id: string;
  /** New content for the capture. Replaces the existing content entirely. */
  content?: string;
  /** The exact name of an existing list to move the capture into. */
  list?: string;
  /** Set to true to move the capture out of its list back to the Inbox. */
  clearList?: boolean;
  /** The new start date (reminder) as an ISO 8601 date and time with a time zone offset, e.g. 2026-10-23T09:00:00+02:00. */
  startDate?: string;
  /** Set to true to remove the capture's start date. */
  clearStartDate?: boolean;
};

export default async function (input: Input) {
  return await updateCapture(input.id, {
    content: input.content,
    list: input.list,
    clearList: input.clearList,
    startDate: input.startDate,
    clearStartDate: input.clearStartDate,
  });
}
