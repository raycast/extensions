import { access, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface AgentRequest {
  action: string;
  input?: unknown;
}

const REQUEST_ID_PATTERN =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;

/**
 * Runs the request file a local agent left in `directory` and writes its
 * response next to it. The deeplink carries only the request ID, so a link
 * opened by a web page has no request to run. The agent deletes the files.
 */
export async function handleAgentRequest(
  directory: string,
  requestId: unknown,
  run: (request: AgentRequest) => Promise<unknown>,
): Promise<void> {
  if (typeof requestId !== "string" || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new Error("Agent Bridge only runs requests from local AI agents");
  }

  const claimed = join(directory, `${requestId}.running.json`);
  // Claiming the request first keeps a repeated link from running it twice.
  try {
    await rename(join(directory, `${requestId}.request.json`), claimed);
  } catch (error) {
    if (!isFileNotFoundError(error)) throw error;
    throw new Error("This Agent Bridge request was already handled or removed");
  }

  let response: { ok: true; result: unknown } | { ok: false; error: string };
  try {
    const request: unknown = JSON.parse(await readFile(claimed, "utf8"));
    if (!isAgentRequest(request)) throw new Error("Invalid agent request");
    response = { ok: true, result: await run(request) };
  } catch (error) {
    response = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // A missing claim means the agent stopped waiting and cleaned up.
  try {
    await access(claimed);
  } catch (error) {
    if (isFileNotFoundError(error)) return;
    throw error;
  }
  const temporary = join(directory, `${requestId}.response.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(response), { mode: 0o600 });
    await rename(temporary, join(directory, `${requestId}.response.json`));
  } finally {
    await rm(temporary, { force: true });
  }
}

function isAgentRequest(value: unknown): value is AgentRequest {
  return (
    typeof value === "object" &&
    value !== null &&
    "action" in value &&
    typeof value.action === "string"
  );
}

function isFileNotFoundError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}
