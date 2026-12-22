import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import { linkSync, mkdtempSync, renameSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, jest, mock, spyOn, test } from "bun:test";

import { mockRaycastApi, open, resetShowToast, showToast } from "../../test-support/fake-raycast-api";
import { fakeCollectionItem, fakeFetch, fakePackFile } from "../../test-support/fake-fetch";

mockRaycastApi();

// A Unix socket path is limited to 104 bytes, so the directory stays short.
const directory = mkdtempSync("/tmp/pulli-v1-");
const socketPath = join(directory, "api.sock");
const flavor = await import("./flavor");
spyOn(flavor, "getSocketPath").mockImplementation(() => socketPath);

const promises = await import("es-toolkit/promise");
const client = await import("./pulli-client");
const { ignoreReply, send } = await import("./v1");
const { wakePulli } = await import("./wake");

const CAPABILITIES = [
	"fetch_detail",
	"fetch_files",
	"create_start",
	"local_sources",
	"force_start",
	"remove_keep_files",
	"remove_trash_files",
	"remove_collection_item",
	"scheduler",
	"scheduler_override",
];

interface Received {
	method: string;
	url: string;
	headers: IncomingHttpHeaders;
	body: unknown;
}

type Answer = (response: ServerResponse, request: Received) => void;

function reply(status: number, body?: unknown): Answer {
	return (response) => {
		response.writeHead(status, { "content-type": "application/json" });
		response.end(body === undefined ? "" : JSON.stringify(body));
	};
}

function refuse(status: number, code: string, message = "wire detail"): Answer {
	return reply(status, { error: { code, message } });
}

let server: Server | undefined;
let received: Received[] = [];
let capabilities: string[] = [];
let answer: Answer = reply(204);

function listen(): Promise<void> {
	server = createServer((request, response) => {
		const chunks: Buffer[] = [];
		request.on("data", (chunk: Buffer) => chunks.push(chunk));
		request.on("end", () => {
			const text = Buffer.concat(chunks).toString("utf8");
			const entry: Received = {
				method: request.method ?? "",
				url: request.url ?? "",
				headers: request.headers,
				body: text ? JSON.parse(text) : undefined,
			};
			if (entry.url === "/v1/info") {
				reply(200, { capabilities })(response, entry);
				return;
			}
			received.push(entry);
			answer(response, entry);
		});
	});
	return new Promise((resolve) => server?.listen(socketPath, resolve));
}

async function hangUp(): Promise<void> {
	const closing = server;
	server = undefined;
	if (!closing) return;
	closing.closeAllConnections();
	await new Promise((resolve) => closing.close(resolve));
}

/// Resolves with the response the next request is waiting on.
function holdNextReply(): Promise<ServerResponse> {
	return new Promise((resolve) => {
		answer = (response) => resolve(response);
	});
}

beforeEach(async () => {
	received = [];
	capabilities = CAPABILITIES;
	answer = reply(204);
	open.mockClear();
	resetShowToast();
	client.forgetCapabilities();
	await listen();
});

afterEach(async () => {
	jest.useRealTimers();
	await hangUp();
	await rm(socketPath, { force: true });
});

afterAll(async () => {
	await rm(directory, { recursive: true });
	mock.restore();
});

describe("transport", () => {
	test("sends no secret and reads a detailed list row by row", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const newer = { ...fakeFetch({ id: "f_8" }), phase: "brand_new_phase" };
		answer = reply(200, { cursor: "c", reset: true, fetches: [fakeFetch(), newer], removed: [] });

		const list = await client.listFetches();

		expect(list.items.map((item) => item.id)).toEqual(["f_7"]);
		expect(list.unreadable).toBe(1);
		expect(received[0]).toMatchObject({ method: "GET", url: "/v1/fetches?detail=full" });
		expect(received[0]?.headers.authorization).toBeUndefined();

		// Polling reads the same row again; the log stays at one line.
		await client.listFetches();
		expect(warn).toHaveBeenCalledTimes(1);
		warn.mockRestore();
	});

	test("reads a pack's files and a collection's items, keeping ordinal gaps", async () => {
		answer = reply(200, { kind: "torrent_pack", files: [fakePackFile({ index: 3 })] });
		const pack = await client.listTorrentPackFiles("f_9");
		expect(pack.files.map((file) => file.index)).toEqual([3]);

		answer = reply(200, { kind: "collection", items: [fakeCollectionItem(), fakeCollectionItem({ ordinal: 2 })] });
		const collection = await client.listCollectionItems("f_10");
		expect(collection.items.map((item) => item.ordinal)).toEqual([0, 2]);
		expect(received.map((request) => request.url)).toEqual([
			"/v1/fetches/f_9/files?detail=full",
			"/v1/fetches/f_10/files?detail=full",
		]);
	});

	test("adds without starting, under a fresh idempotency key each time", async () => {
		answer = reply(201, { ...fakeFetch(), detail: undefined });

		await client.addFetch("/Users/someone/a.torrent");
		await client.addFetch("/Users/someone/a.torrent");

		expect(received[0]).toMatchObject({
			method: "POST",
			url: "/v1/fetches",
			body: { url: "/Users/someone/a.torrent", filename: null, start: false },
		});
		const keys = received.map((request) => request.headers["idempotency-key"]);
		expect(keys[0]).toMatch(/^[!-~]{16,64}$/);
		expect(keys[1]).not.toBe(keys[0]);
	});

	test("each write names its own route", async () => {
		await client.startFetch("f_1");
		await client.startFetch("f_1", { force: true });
		await client.stopFetch("a/b?c");
		await client.removeFetch("f_1", "keep");
		await client.removeFetch("f_1", "trash");
		await client.removeCollectionItem("f_1", 2);
		await client.setSchedulerMode("sleep");

		expect(received.map(({ method, url, body }) => [method, url, body])).toEqual([
			["POST", "/v1/fetches/f_1/start", undefined],
			["POST", "/v1/fetches/f_1/start", { force: true }],
			["POST", "/v1/fetches/a%2Fb%3Fc/stop", undefined],
			["DELETE", "/v1/fetches/f_1?files=keep", undefined],
			["DELETE", "/v1/fetches/f_1?files=trash", undefined],
			["DELETE", "/v1/fetches/f_1/files/2", undefined],
			["POST", "/v1/scheduler/override", { mode: "sleep" }],
		]);
	});

	test("an id that would name another route never leaves", async () => {
		await expect(client.stopFetch("..")).rejects.toMatchObject({ code: "not_found" });
		expect(received).toEqual([]);
	});

	test("a missing capability is refused, then asked again after an update", async () => {
		capabilities = CAPABILITIES.filter((capability) => capability !== "create_start");

		await expect(client.addFetch("https://cdn.example.com/a.zip")).rejects.toMatchObject({
			code: "capability_unsupported",
			message: "Update Pulli to add fetches without starting them.",
		});
		expect(received).toEqual([]);

		capabilities = CAPABILITIES;
		answer = reply(201, fakeFetch());
		await expect(client.addFetch("https://cdn.example.com/a.zip")).resolves.toMatchObject({ id: "f_7" });
	});

	test.each([
		{ answer: refuse(409, "fetch_finished"), code: "fetch_finished", message: "That fetch has already finished." },
		{
			answer: refuse(404, "not_found", "no such fetch"),
			code: "not_found",
			message: "Pulli refused the request: no such fetch",
		},
		{
			answer: refuse(418, "brand_new_code", "something new"),
			code: "protocol",
			message: "Pulli refused the request: something new",
		},
		{
			answer: reply(500, { nope: true }),
			code: "protocol",
			message: "Pulli answered 500 with an error this extension can't read.",
		},
	])("maps a refusal to $code", async ({ answer: refusal, code, message }) => {
		answer = refusal;

		await expect(client.stopFetch("f_1")).rejects.toMatchObject({ name: "PulliError", code, message });
	});

	test("a reply of the wrong shape is a protocol failure", async () => {
		answer = reply(200, { rows: [] });

		await expect(client.listFetches()).rejects.toMatchObject({ code: "protocol" });
	});

	test("no socket, and a socket nobody serves, both read as not running", async () => {
		// A second name for the socket file outlives the server, as a Pulli that
		// crashed leaves its own behind.
		linkSync(socketPath, `${socketPath}.kept`);
		await hangUp();
		await expect(client.stopFetch("f_1")).rejects.toMatchObject({ code: "not_running" });

		renameSync(`${socketPath}.kept`, socketPath);
		await expect(client.stopFetch("f_1")).rejects.toMatchObject({ code: "not_running" });
	});

	test("a call that gets no answer gives up at its deadline", async () => {
		const held = holdNextReply();
		const stopping = send({ method: "POST", path: "/v1/fetches/f_1/stop", timeoutMs: 50 }, ignoreReply);

		await expect(stopping).rejects.toMatchObject({ code: "timeout" });
		await held;
	});
});

describe("wakePulli", () => {
	test("says it is opening a Pulli that isn't listening, and returns once it is", async () => {
		await hangUp();
		open.mockImplementationOnce(async () => {
			// Before the wait, or the command looks dead for up to 20 seconds.
			expect(showToast).toHaveBeenCalledWith({ style: "animated", title: "Opening Pulli…" });
			await listen();
		});

		await wakePulli();

		expect(open).toHaveBeenCalledWith("pulli-dev://");
	});

	test("a Pulli that never listens points at the switch", async () => {
		await hangUp();
		// The wait is real otherwise: twenty seconds of pauses between probes.
		const pause = spyOn(promises, "delay").mockResolvedValue(undefined);

		await expect(wakePulli()).rejects.toMatchObject({
			code: "not_running",
			message: expect.stringContaining("CLI & local integrations"),
		});
		expect(open).toHaveBeenCalledTimes(1);
		pause.mockRestore();
	});
});
