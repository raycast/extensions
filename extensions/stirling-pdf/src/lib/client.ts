import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Backend } from "./backend";
import { httpError, RequestError } from "./errors";
import { encodeMultipart } from "./multipart";
import { resultName, saveResult } from "./output";
import type { ToolRequest } from "./tools";

/** OCR and conversions run in one long request; Stirling stops them after 20 minutes by default. */
const TOOL_TIMEOUT_MS = 20 * 60 * 1000;
const AVAILABILITY_TIMEOUT_MS = 5000;
const MAX_TEXT_BYTES = 1024 * 1024;
const REDACTION_MATCHES_HEADER = "x-stirling-redaction-matches";

export interface ToolResult {
  path: string;
  /** Redactions made, when the server reports it */
  redactionMatches?: number;
}

interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  fallbackFolder?: string;
  /** Saves the result there instead of next to the source */
  outputFolder?: string;
}

/** Runs one tool and saves its result. */
export async function runTool(backend: Backend, request: ToolRequest, options: CallOptions = {}): Promise<ToolResult> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? TOOL_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const multipart = await encodeMultipart(request);
    const response = await send(backend, "POST", request.path, signal, {
      headers: { "Content-Type": multipart.contentType, "Content-Length": String(multipart.contentLength) },
      chunks: multipart.chunks(),
    });
    await assertFileResponse(response, backend, request);
    const path = await saveResult(
      response,
      resultName(response.headers, request),
      request,
      signal,
      options.fallbackFolder,
      options.outputFolder,
    );
    const matches = Number.parseInt(String(response.headers[REDACTION_MATCHES_HEADER] ?? ""), 10);
    return { path, redactionMatches: Number.isNaN(matches) ? undefined : matches };
  } catch (error) {
    if (options.signal?.aborted) throw new RequestError("Cancelled.", { cancelled: true });
    if (timeout.aborted) throw new RequestError("The server took too long to answer.");
    throw toRequestError(error, backend, request);
  }
}

/** Throws when the server says the tool is disabled. Any other answer lets the operation continue. */
export async function assertToolAvailable(
  backend: Backend,
  endpoint: string,
  cancellation?: AbortSignal,
): Promise<void> {
  let status: { enabled?: boolean; reason?: string | null } | undefined;
  try {
    const timeout = AbortSignal.timeout(AVAILABILITY_TIMEOUT_MS);
    const signal = cancellation ? AbortSignal.any([cancellation, timeout]) : timeout;
    const response = await send(backend, "GET", "config/endpoints-availability", signal);
    if (response.statusCode !== 200) {
      response.destroy();
      return;
    }
    status = JSON.parse(await readText(response))?.[endpoint];
  } catch {
    return;
  }
  if (status?.enabled === false) {
    const server = backend.kind === "cloud" ? "Stirling Cloud" : "your server";
    const reason =
      status.reason === "DEPENDENCY"
        ? ": a required program is not installed"
        : status.reason === "CONFIG"
          ? " by its configuration"
          : "";
    throw new RequestError(`This tool is disabled on ${server}${reason}.`);
  }
}

function send(
  backend: Backend,
  method: "GET" | "POST",
  path: string,
  signal: AbortSignal,
  body?: { headers: Record<string, string>; chunks: AsyncGenerator<Buffer> },
): Promise<IncomingMessage> {
  const url = new URL(`${backend.baseUrl}/api/v1/${path}`);
  const transport = url.protocol === "https:" ? https : http;
  // node:http instead of fetch: no 5 minute header timeout, and redirects never carry the API key to another host.
  return new Promise((resolve, reject) => {
    const request = transport.request(url, {
      method,
      signal,
      headers: { Accept: "*/*", ...(backend.apiKey && { "X-API-KEY": backend.apiKey }), ...body?.headers },
    });
    request.on("response", resolve);
    request.on("error", reject);
    if (body) pipeline(Readable.from(body.chunks), request).catch(reject);
    else request.end();
  });
}

async function assertFileResponse(response: IncomingMessage, backend: Backend, request: ToolRequest): Promise<void> {
  const status = response.statusCode ?? 0;
  if (status >= 300 && status < 400) {
    response.destroy();
    // Stirling reports web page problems as a redirect to its own page, with an error code.
    if (request.path === "convert/url/pdf" && /[?&]error=/.test(response.headers.location ?? "")) {
      throw new RequestError(
        "Stirling could not convert this web page. Its URL may be wrong, unreachable or blocked.",
        {
          status,
        },
      );
    }
    throw new RequestError("The server redirected the request. Check the server URL, including http or https.", {
      status,
      needsPreferences: true,
    });
  }
  if (status !== 200) {
    // The server may close the connection before the upload ends, for example on 413.
    const body = await readText(response).catch(() => "");
    response.destroy();
    throw httpError(status, body, backend, request.path);
  }
  const type = response.headers["content-type"] ?? "";
  if (/^(text\/html|application\/json)/i.test(type)) {
    response.destroy();
    throw new RequestError("The server did not return a file. Check that the server URL points to Stirling PDF.", {
      needsPreferences: true,
    });
  }
}

async function readText(response: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += (chunk as Buffer).length;
    if (size > MAX_TEXT_BYTES) break;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function toRequestError(error: unknown, backend: Backend, request: ToolRequest): Error {
  if (error instanceof RequestError) return error;
  const { code, message, path } = error as NodeJS.ErrnoException;
  if (path && request.files.includes(path)) {
    const problem = code === "ENOENT" ? "The source file no longer exists." : "The source file cannot be read.";
    return new RequestError(problem, { fileSpecific: true });
  }
  const host = new URL(backend.baseUrl).host;
  switch (code) {
    case "ECONNREFUSED":
    case "ENOTFOUND":
    case "EHOSTUNREACH":
    case "ENETUNREACH":
    case "ETIMEDOUT":
    case "EAI_AGAIN":
      return new RequestError(`Cannot reach ${host}. Check your connection and the server URL.`, {
        needsPreferences: backend.kind === "selfHosted",
      });
    case "ECONNRESET":
    case "EPIPE":
      return new RequestError(`${host} closed the connection. The file may be too large.`, { fileSpecific: true });
    case "ENOSPC":
      return new RequestError("There is not enough disk space to save the result.");
    default:
      return new RequestError(message || "The request failed.");
  }
}
