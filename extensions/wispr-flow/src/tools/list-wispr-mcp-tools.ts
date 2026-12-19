import { listTools } from "../mcp/client";

/**
 * Lists every tool the Wispr Flow MCP server offers to this account, with
 * its description and input schema. The server can add tools over time, so
 * this is the way to find tools that have no dedicated Raycast tool.
 */
export default async function tool() {
  const tools = await listTools();
  return tools.map(({ name, description, inputSchema, annotations }) => ({
    name,
    description,
    inputSchema,
    annotations,
  }));
}
