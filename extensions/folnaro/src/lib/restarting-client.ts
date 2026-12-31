import { FolnaroError } from "./errors";
import type { ToolClient, ToolResult } from "./mcp-client";

/**
 * Keeps one client for all calls of a command and replaces it only once it is lost (its helper
 * exited, never started or failed its handshake). A request that times out fails alone; the calls next to it go on.
 *
 * A failed lookup is kept too, so one search looks for Folnaro once and not once per call. Try
 * Again looks again (`retry`). A failed call is never repeated on its own.
 */
export class RestartingClient implements ToolClient {
  private current?: ToolClient;
  private lookupFailure?: { error: unknown };
  private closed = false;

  constructor(private readonly create: () => ToolClient) {}

  get lost(): boolean {
    return this.closed;
  }

  async listToolNames(): Promise<Set<string>> {
    return this.client().listToolNames();
  }

  async callTool<T>(name: string, args?: Record<string, unknown>, timeoutMs?: number): Promise<ToolResult<T>> {
    return this.client().callTool<T>(name, args, timeoutMs);
  }

  /** The person asked to try again: Folnaro may be installed or chosen in the settings by now. */
  retry(): void {
    this.lookupFailure = undefined;
  }

  close(): void {
    this.closed = true;
    this.current?.close();
    this.current = undefined;
  }

  private client(): ToolClient {
    if (this.closed) throw new FolnaroError("helperExited", "The connection to Folnaro was closed.");
    if (this.lookupFailure) throw this.lookupFailure.error;
    if (this.current?.lost) {
      this.current.close();
      this.current = undefined;
    }
    try {
      return (this.current ??= this.create());
    } catch (error) {
      this.lookupFailure = { error };
      throw error;
    }
  }
}
