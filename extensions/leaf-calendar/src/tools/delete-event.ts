import { Action, Tool } from "@raycast/api";
import { withLeaf } from "../lib/ai";
import { formatEventTime, SCOPE_NAMES } from "../lib/tool-input";
import type { MoveScope } from "../lib/types";

type Input = {
  /** The event's ID from Get Events. */
  id: string;
  /** For a repeating event, what to delete: "this" occurrence (the default), "following" ones too, or "all" of them. */
  scope?: MoveScope;
  /** Whether guests get a cancellation email. Defaults to true. */
  notifyGuests?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const event = await withLeaf((client) => client.call("events.get", { id: input.id }));
  return {
    style: Action.Style.Destructive,
    message: `Delete ${event.title || "this event"}?`,
    info: [
      { name: "When", value: formatEventTime(event) },
      { name: "Repeating", value: input.scope && SCOPE_NAMES[input.scope] },
      {
        name: "Guests",
        value: event.guests.length
          ? `${event.guests.length}, ${input.notifyGuests === false ? "not emailed" : "emailed a cancellation"}`
          : undefined,
      },
    ],
  };
};

/** Deletes an event from Leaf Calendar. */
export default async function tool(input: Input) {
  return withLeaf(async (client) => {
    const event = await client.call("events.get", { id: input.id });
    await client.call("events.delete", {
      id: event.id,
      scope: input.scope,
      notifyGuests: event.guests.length ? (input.notifyGuests ?? true) : undefined,
    });
    return { deleted: event.title || "(No title)" };
  });
}
