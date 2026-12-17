import { read } from "../lib/tools";

/** Read totals: active, completed, overdue, flagged, and urgent reminders, lists, and sections. */
export default async function tool() {
  return read(["stats"]);
}
