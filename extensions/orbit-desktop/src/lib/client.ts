import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

export interface Connection {
  command: string;
  args: string[];
  env?: Record<string, string>;
  cwd?: string;
}

export type OrbitCall = (
  name: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

export async function withOrbit<T>(
  connection: Connection,
  run: (call: OrbitCall) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const client = new Client(
    { name: "orbit-raycast", version: "0.2.0" },
    { versionNegotiation: { mode: "legacy" } },
  );
  const transport = new StdioClientTransport({
    ...connection,
    stderr: "ignore",
  });
  // The SDK closes failed handshakes without awaiting process shutdown.
  const close = transport.close.bind(transport);
  let closing: Promise<void> | undefined;
  transport.close = () => (closing ??= close());
  const options = { signal, timeout: 10_000 };

  try {
    try {
      await client.connect(transport, options);
    } catch {
      signal?.throwIfAborted();
      throw new Error(
        "Could not connect to Orbit. Open or update Orbit, then refresh.",
      );
    }

    return await run(async (name, args) => {
      const writing = name.startsWith("manage-");
      let result;
      try {
        result = await client.request(
          { method: "tools/call", params: { name, arguments: args } },
          options,
        );
      } catch {
        signal?.throwIfAborted();
        throw new Error(
          writing
            ? "Could not confirm the save. Check Orbit before trying again to avoid adding it twice."
            : "Could not read Orbit content. Refresh and try again.",
        );
      }
      if (result.isError) {
        throw new Error(
          writing
            ? "Orbit rejected the save. The project may have changed; reload it and try again."
            : "Orbit could not read the requested content.",
        );
      }
      try {
        return JSON.parse(
          result.content
            .filter((content) => content.type === "text")
            .map((content) => content.text)
            .join("\n"),
        );
      } catch {
        throw new Error(
          writing
            ? "Could not confirm the save. Check Orbit before trying again to avoid adding it twice."
            : "Orbit returned unreadable content.",
        );
      }
    });
  } finally {
    await transport.close();
  }
}
