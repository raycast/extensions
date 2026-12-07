import { read } from "../lib/tools";

/** Read every tag used in Reminders. */
export default async function tool() {
  return read(["tags"]);
}
