import { Tool } from "@raycast/api";
import { openConnection } from "../lib/app";
import { allConnections, readSections } from "../lib/connections";

type Input = {
  /**
   * The id of the connection to open. Get it from the get-connections tool.
   */
  id: string;
  /**
   * Open it in a new window instead of the window that is already open. Leave it out unless the user asks for a new window.
   */
  newWindow?: boolean;
};

function find(id: string) {
  return allConnections(readSections()).find((c) => c.id === id) ?? null;
}

// Production connections are confirmed first, like the app sets production apart.
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const c = find(input.id);
  if (!c || c.environment !== "production") return undefined;
  return { message: `Open ${c.name}? It is a production connection.`, info: [{ name: "Address", value: c.address }] };
};

export default async function openConnectionTool(input: Input) {
  const c = find(input.id);
  if (!c) return `No connection with id ${input.id}. Call get-connections for the ids.`;
  const opened = await openConnection(c.id, input.newWindow ?? false);
  return opened
    ? `Opened ${c.name} in NothingTable.`
    : `NothingTable is too old to open connections from Raycast; it needs to be updated.`;
}
