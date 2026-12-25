// HTTP/1.1 over the Unix socket the Mac app serves its v1 API on. Every call
// opens a connection of its own. No secret goes with it: the socket is the
// user's own, and Pulli serves it only while CLI & local integrations is on.

import { request as httpRequest, type OutgoingHttpHeaders } from "node:http";
import { createConnection } from "node:net";
import { type } from "arktype";
import { getSocketPath } from "./flavor";
import { ApiErrorSchema, ErrorCodeSchema, type ErrorCode } from "./generated/v1.generated";
import { notListening, PulliError } from "./pulli-error";

const CALL_TIMEOUT_MS = 10_000;
const LISTEN_PROBE_TIMEOUT_MS = 1_000;

export interface V1Call {
	method: "GET" | "POST" | "PATCH" | "DELETE";
	path: string;
	body?: object;
	headers?: Record<string, string>;
	timeoutMs?: number;
}

/// Reads a reply into its type, or says why it can't. An ArkType schema is one.
export type ReplyReader<TReply> = (data: unknown) => TReply | type.errors;

/// For a call whose reply carries nothing the extension reads.
export function ignoreReply(): null {
	return null;
}

export async function send<TReply>(call: V1Call, read: ReplyReader<TReply>): Promise<TReply> {
	const { status, text } = await exchange(call);
	const data = parseBody(status, text);
	if (status < 200 || status >= 300) {
		throw refusal(status, data);
	}
	const reply = read(data);
	if (reply instanceof type.errors) {
		throw new PulliError(
			"protocol",
			`Pulli sent a reply this version of the extension can't read. Update the extension. (${reply.summary})`,
		);
	}
	return reply;
}

/// Whether a Pulli is accepting connections. A socket file left by a Pulli
/// that has quit refuses them; a stalled socket times out so startup waits stay bounded.
export function isListening(timeoutMs = LISTEN_PROBE_TIMEOUT_MS): Promise<boolean> {
	return new Promise((resolve, reject) => {
		const socket = createConnection({ path: getSocketPath() });
		let settled = false;
		const finish = (cb: () => void) => {
			if (settled) return;
			settled = true;
			socket.setTimeout(0);
			socket.destroy();
			cb();
		};
		socket.setTimeout(timeoutMs, () => {
			finish(() => resolve(false));
		});
		socket.once("connect", () => {
			finish(() => resolve(true));
		});
		socket.once("error", (error: NodeJS.ErrnoException) => {
			finish(() => {
				if (isNobodyListening(error)) {
					resolve(false);
					return;
				}
				reject(connectionFailure(error));
			});
		});
	});
}

interface Reply {
	status: number;
	text: string;
}

function exchange(call: V1Call): Promise<Reply> {
	const payload = call.body === undefined ? undefined : JSON.stringify(call.body);
	const deadline = new AbortController();
	const timer = setTimeout(() => deadline.abort(), call.timeoutMs ?? CALL_TIMEOUT_MS);

	const reply = new Promise<Reply>((resolve, reject) => {
		const fail = (error: NodeJS.ErrnoException) => {
			reject(deadline.signal.aborted ? timedOut() : requestFailure(error));
		};
		const outgoing = httpRequest(
			{
				socketPath: getSocketPath(),
				method: call.method,
				path: call.path,
				headers: requestHeaders(call),
				signal: deadline.signal,
				agent: false,
			},
			(incoming) => {
				const chunks: Buffer[] = [];
				incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
				incoming.on("error", fail);
				incoming.on("end", () => {
					resolve({ status: incoming.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") });
				});
			},
		);
		outgoing.on("error", fail);
		outgoing.end(payload);
	});

	return reply.finally(() => clearTimeout(timer));
}

function requestHeaders(call: V1Call): OutgoingHttpHeaders {
	const headers: OutgoingHttpHeaders = { host: "localhost", ...call.headers };
	if (call.body !== undefined) headers["content-type"] = "application/json";
	return headers;
}

function isNobodyListening(error: NodeJS.ErrnoException): boolean {
	return error.code === "ENOENT" || error.code === "ECONNREFUSED";
}

function requestFailure(error: NodeJS.ErrnoException): PulliError {
	if (isNobodyListening(error)) return notListening();
	return connectionFailure(error);
}

function connectionFailure(error: Error): PulliError {
	return new PulliError("transport", `The connection to Pulli failed: ${error.message}`);
}

function timedOut(): PulliError {
	return new PulliError("timeout", "Pulli took too long to respond. Bring it forward and check.");
}

/// An empty body, such as a `204`, reads as nothing.
function parseBody(status: number, text: string): unknown {
	if (text === "") return undefined;
	try {
		return JSON.parse(text);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new PulliError("protocol", `Pulli answered ${status} with a body that isn't JSON: ${reason}`);
	}
}

/// `ApiError` with its code left open, so a code from a newer Pulli keeps its
/// message.
const RefusalSchema = type({ error: ApiErrorSchema.omit("code").merge({ code: "string" }) });

/// Pulli's messages are written for a developer. These say what happened.
const REFUSAL_COPY: Partial<Record<ErrorCode, string>> = {
	fetch_finished: "That fetch has already finished.",
	url_unsupported: "Pulli can't download that URL. It takes http, https and magnet links.",
	capability_unsupported: "Update Pulli and try again.",
	api_version_unsupported: "This extension and your Pulli don't match. Update both.",
};

function refusal(status: number, data: unknown): PulliError {
	const body = RefusalSchema(data);
	if (body instanceof type.errors) {
		return new PulliError("protocol", `Pulli answered ${status} with an error this extension can't read.`);
	}
	const fallback = `Pulli refused the request: ${body.error.message}`;
	const code = ErrorCodeSchema(body.error.code);
	if (code instanceof type.errors) return new PulliError("protocol", fallback);
	return new PulliError(code, REFUSAL_COPY[code] ?? fallback);
}
