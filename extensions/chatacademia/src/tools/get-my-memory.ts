import { getMyMemory } from "../lib/api";

/**
 * Read what ChatAcademia has saved about the signed-in user: profile summary (role, field, institution, preferences), active research and whether learning from chats is on. Free. Use it to tailor research help or when the user asks what ChatAcademia knows about them.
 */
export default async function tool() {
  return getMyMemory();
}
