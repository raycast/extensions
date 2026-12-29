import { FolnaroError, isFolnaroError, type FolnaroErrorKind } from "./errors";
import type { ToolClient, ToolResult } from "./mcp-client";

/** After these the helper is gone or not trusted; the next call needs a new one. */
const LOST: ReadonlySet<FolnaroErrorKind> = new Set(["appNotInstalled", "helperMissing", "helperExited", "timeout"]);

/**
 * Keeps one client and replaces it after it was lost, so "Try Again" works once Folnaro is
 * installed, updated or answering again. A failed call is never repeated on its own.
 */
export class RestartingClient implements ToolClient {
  private current?: ToolClient;
  private closed = false;

  constructor(private readonly create: () => ToolClient) {}

  listToolNames(): Promise<Set<string>> {
    return this.run((client) => client.listToolNames());
  }

  callTool<T>(name: string, args?: Record<string, unknown>, timeoutMs?: number): Promise<ToolResult<T>> {
    return this.run((client) => client.callTool<T>(name, args, timeoutMs));
  }

  close(): void {
    this.closed = true;
    this.current?.close();
    this.current = undefined;
  }

  private async run<T>(body: (client: ToolClient) => Promise<T>): Promise<T> {
    if (this.closed) throw new FolnaroError("helperExited", "The connection to Folnaro was closed.");
    const client = (this.current ??= this.create());
    try {
      return await body(client);
    } catch (error) {
      if (this.current === client && isFolnaroError(error) && LOST.has(error.kind)) {
        this.current = undefined;
        client.close();
      }
      throw error;
    }
  }
}
