import { withLeaf } from "../lib/ai";

/** The calendars in Leaf Calendar, with which ones can take new events. */
export default async function tool() {
  const calendars = await withLeaf((client) => client.call("calendars.list"));
  return calendars.map(({ id, name, account, canEdit, isDefault }) => ({ id, name, account, canEdit, isDefault }));
}
