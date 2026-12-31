import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StdioClientTransport,
  type StdioServerParameters,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { refusal, states, YogurtError } from "./errors";

export const helperPath =
  "/Applications/Yogurt.app/Contents/Resources/bin/yogurt-mcp";
export type Call = (
  name: string,
  args?: Record<string, unknown>,
  signal?: AbortSignal,
) => Promise<string>;

type Options = { server: StdioServerParameters; timeout?: number };

// Each operation owns its helper so navigation, errors, and timeouts cannot leave a relay behind.
export function createCaller(options?: Options): Call {
  return async (name, args = {}, signal) => {
    if (!options) {
      if (process.env.NODE_ENV === "test")
        throw new Error("Tests must provide a stub MCP server.");
      try {
        await access(helperPath, constants.X_OK);
      } catch {
        throw new YogurtError(states.missing);
      }
    }
    signal?.throwIfAborted();
    const server = options?.server ?? { command: helperPath };
    const transport = new StdioClientTransport({
      ...server,
      env: { ...server.env, YOGURT_MCP_NO_LAUNCH: "1" },
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4096);
    });
    const client = new Client({ name: "yogurt-raycast", version: "1.0.0" });
    try {
      await client.connect(transport, {
        timeout: options?.timeout ?? 10000,
        signal,
      });
      const result = await client.callTool(
        { name, arguments: args },
        undefined,
        {
          timeout: options?.timeout ?? (name === "ask" ? 180000 : 20000),
          signal,
        },
      );
      if (
        !Array.isArray(result.content) ||
        result.content.some(
          (part) => part.type !== "text" || typeof part.text !== "string",
        )
      ) {
        throw new YogurtError(states.invalid);
      }
      const text = result.content.map((part) => part.text).join("\n");
      if (result.isError) throw refusal(text);
      return text;
    } catch (error) {
      if (error instanceof YogurtError || signal?.aborted) throw error;
      if (/isn't running|is closed/i.test(stderr))
        throw new YogurtError(states.closed);
      if (error instanceof Error && /timed out|timeout/i.test(error.message))
        throw new YogurtError(states.timeout);
      throw new YogurtError(states.connection);
    } finally {
      await client.close().catch(() => undefined);
      await transport.close().catch(() => undefined);
    }
  };
}

export const callYogurt = createCaller();
