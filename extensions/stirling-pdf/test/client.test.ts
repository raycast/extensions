import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Backend } from "../src/lib/backend";
import { runBatch, summarize } from "../src/lib/batch";
import { assertToolAvailable, runTool } from "../src/lib/client";
import type { RequestError } from "../src/lib/errors";
import { compress, merge, ocr, pdfToWord, redact, removePassword, urlToPdf, watermarkImage } from "../src/lib/tools";

type Handler = (request: IncomingMessage, response: ServerResponse, body: Buffer) => void;

let folder: string;
let source: string;
let servers: http.Server[];

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "stirling-test-")));
  source = join(folder, "report.pdf");
  await writeFile(source, "original");
  servers = [];
});

afterEach(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  await rm(folder, { recursive: true, force: true });
});

async function serve(handler: Handler, apiKey?: string): Promise<Backend> {
  const server = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    handler(request, response, Buffer.concat(chunks));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { kind: "selfHosted", baseUrl: `http://127.0.0.1:${port}/pdf`, apiKey };
}

function sendFile(response: ServerResponse, fileName: string, headers: Record<string, string> = {}) {
  response.writeHead(200, {
    "Content-Type": "application/pdf",
    "Content-Disposition": `form-data; name="attachment"; filename="${fileName}"`,
    ...headers,
  });
  response.end("%PDF-1.7 result");
}

function failure(promise: Promise<unknown>): Promise<RequestError> {
  return promise.then(
    () => Promise.reject(new Error("The call should have failed")),
    (error: RequestError) => error,
  );
}

test("sends the files, fields and key to the configured server", async () => {
  let received: { url?: string; key?: unknown; form?: FormData } = {};
  const backend = await serve(async (request, response, body) => {
    const form = await new Response(body as BodyInit, {
      headers: { "Content-Type": request.headers["content-type"] ?? "" },
    }).formData();
    received = { url: request.url, key: request.headers["x-api-key"], form };
    expect(Number(request.headers["content-length"])).toBe(body.length);
    sendFile(response, "merged.pdf");
  }, "secret");
  const second = join(folder, 'été "2".pdf');
  await writeFile(second, "second");

  await runTool(backend, merge([second, source], { generateToc: true, removeCertSign: false }));

  expect(received.url).toBe("/pdf/api/v1/general/merge-pdfs");
  expect(received.key).toBe("secret");
  const files = received.form?.getAll("fileInput") as File[];
  expect(await Promise.all(files.map((file) => file.text()))).toEqual(["second", "original"]);
  expect(files[0].name.normalize("NFC")).toContain("été");
  expect(received.form?.get("generateToc")).toBe("true");
  expect(received.form?.get("sortType")).toBe("orderProvided");
});

test("sends no key header without a key, and repeats list fields", async () => {
  let headers: http.IncomingHttpHeaders = {};
  let languages: unknown[] = [];
  const backend = await serve(async (request, response, body) => {
    headers = request.headers;
    const init = { headers: { "Content-Type": headers["content-type"] ?? "" } };
    languages = (await new Response(body as BodyInit, init).formData()).getAll("languages");
    sendFile(response, "report.pdf");
  });

  await runTool(
    backend,
    ocr(source, { languages: ["fra", "eng"], ocrType: "skip-text", deskew: false, rotatePages: false }),
  );

  expect(headers).not.toHaveProperty("x-api-key");
  expect(languages).toEqual(["fra", "eng"]);
});

test("never overwrites the source or an earlier result", async () => {
  const backend = await serve((_request, response) => sendFile(response, "report.pdf"));

  const first = await runTool(backend, compress(source, 5));
  const second = await runTool(backend, compress(source, 5));

  expect(await readFile(source, "utf8")).toBe("original");
  expect(basename(first.path)).toBe("report-compressed.pdf");
  expect(basename(second.path)).toBe("report-compressed-2.pdf");
  expect(dirname(first.path)).toBe(folder);
});

test.each([
  ["r%C3%A9sultat%20final.pdf", "résultat final.pdf"],
  ["..%2F..%2Fescape.pdf", "escape.pdf"],
  ["..%5Cescape.pdf", "escape.pdf"],
  [".hidden.pdf", "hidden.pdf"],
  ["100%.pdf", "100%.pdf"],
  ["pages.zip", "pages.zip"],
  [`long.${"x".repeat(300)}`, "long.pdf"],
])("saves the served name %s as %s inside the source folder", async (served, expected) => {
  const backend = await serve((_request, response) => sendFile(response, served));
  const { path } = await runTool(backend, compress(source, 5));
  expect(path).toBe(join(folder, expected));
});

test("uses the content type when the server gives no name", async () => {
  const backend = await serve((_request, response) => {
    response.writeHead(200, { "Content-Type": "application/zip" });
    response.end("result");
  });
  const { path } = await runTool(backend, compress(source, 5));
  expect(basename(path)).toBe("report-compressed.zip");
});

test("keeps very long names within the file system limit", async () => {
  const backend = await serve((_request, response) =>
    sendFile(response, `${encodeURIComponent("文".repeat(150))}.pdf`),
  );
  const { path } = await runTool(backend, compress(source, 5));
  expect(Buffer.byteLength(basename(path))).toBeLessThanOrEqual(255);
});

test("saves a web page in the fallback folder", async () => {
  const backend = await serve((_request, response) => sendFile(response, "example.pdf"));
  const { path } = await runTool(backend, urlToPdf("https://example.com"), { fallbackFolder: folder });
  expect(path).toBe(join(folder, "example.pdf"));
});

test("reports the number of redactions", async () => {
  const backend = await serve((_request, response) =>
    sendFile(response, "redacted.pdf", { "X-Stirling-Redaction-Matches": "0" }),
  );
  const options = { useRegex: false, wholeWordSearch: false, caseSensitive: false, convertPDFToImage: false };
  const result = await runTool(backend, redact(source, { listOfText: "x", ...options }));
  expect(result.redactionMatches).toBe(0);
});

test("does not follow redirects, so the key stays on the configured server", async () => {
  let reached = false;
  const other = await serve((_request, response) => {
    reached = true;
    sendFile(response, "x.pdf");
  });
  const backend = await serve((_request, response) => {
    response.writeHead(302, { Location: `${other.baseUrl}/api/v1/misc/compress-pdf` });
    response.end();
  }, "secret");

  const error = await failure(runTool(backend, compress(source, 5)));

  expect(error.options.needsPreferences).toBe(true);
  expect(reached).toBe(false);
});

test.each([
  [400, { message: "Bad pages" }, "Bad pages", undefined],
  [401, {}, "Login is enabled", true],
  [402, { error: "PAYG_LIMIT_REACHED" }, "credits", undefined],
  [403, {}, "may be disabled", true],
  [413, {}, "too large", undefined],
  [422, { detail: "Corrupted file" }, "Corrupted file", undefined],
  [500, { error: "Boom" }, "Boom", undefined],
])("explains HTTP %i and saves nothing", async (status, body, message, needsPreferences) => {
  const backend = await serve((_request, response) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  });

  const error = await failure(runTool(backend, compress(source, 5)));

  expect(error.message).toContain(message);
  expect(error.options.needsPreferences).toBe(needsPreferences);
  expect(await readdir(folder)).toEqual(["report.pdf"]);
});

test("explains a refusal sent before the upload ends", async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(413, { Connection: "close" });
    response.end(() => response.destroy());
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await writeFile(source, Buffer.alloc(20 * 1024 * 1024));

  const error = await failure(
    runTool({ kind: "selfHosted", baseUrl: `http://127.0.0.1:${port}` }, compress(source, 5)),
  );

  expect(error.message).toContain("too large");
});

test("sends attachments under their own field names", async () => {
  let form: FormData | undefined;
  const backend = await serve(async (request, response, body) => {
    const init = { headers: { "Content-Type": request.headers["content-type"] ?? "" } };
    form = await new Response(body as BodyInit, init).formData();
    sendFile(response, "report.pdf");
  });
  const image = join(folder, "logo.png");
  await writeFile(image, "png");

  await runTool(backend, watermarkImage(source, { image, height: 80, rotation: 0, opacity: 0.5, flatten: false }));

  const attached = form?.get("watermarkImage") as File;
  expect(await attached.text()).toBe("png");
  expect(attached.type).toBe("image/png");
  expect(await (form?.get("fileInput") as File).text()).toBe("original");
});

test("declares PDF files as application/pdf, which conversions require", async () => {
  let type = "";
  const backend = await serve(async (request, response, body) => {
    const init = { headers: { "Content-Type": request.headers["content-type"] ?? "" } };
    const form = await new Response(body as BodyInit, init).formData();
    type = (form.get("fileInput") as File).type;
    sendFile(response, "report.docx");
  });
  await runTool(backend, pdfToWord(source, "docx"));
  expect(type).toBe("application/pdf");
});

test("keeps the result when the source folder disappears during the request", async () => {
  const fallbackFolder = join(folder, "fallback");
  const gone = join(folder, "gone");
  await mkdir(fallbackFolder);
  await mkdir(gone);
  await writeFile(join(gone, "a.pdf"), "a");
  const backend = await serve(async (_request, response) => {
    await rm(gone, { recursive: true });
    sendFile(response, "a.pdf");
  });
  const { path } = await runTool(backend, compress(join(gone, "a.pdf"), 5), { fallbackFolder });
  expect(path).toBe(join(fallbackFolder, "a-compressed.pdf"));
});

test("a web page error is not reported as a wrong server URL", async () => {
  const backend = await serve((_request, response) => {
    response.writeHead(303, { Location: "/url-to-pdf?error=error.urlNotReachable" });
    response.end();
  });
  const error = await failure(runTool(backend, urlToPdf("https://example.invalid")));
  expect(error.message).toContain("web page");
  expect(error.options.needsPreferences).toBeUndefined();
});

async function batchOf(statuses: Record<string, number>, matches?: string) {
  const received: string[] = [];
  const backend = await serve((request, response, body) => {
    if (request.method === "GET") return response.writeHead(404).end();
    const name = /filename="([^"]+)"/.exec(body.toString())?.[1] ?? "";
    received.push(name);
    if (statuses[name] === 200) {
      return sendFile(response, name, matches ? { "X-Stirling-Redaction-Matches": matches } : {});
    }
    response.writeHead(statuses[name]).end(JSON.stringify({ message: "Refused" }));
  });
  const requests = await Promise.all(
    Object.keys(statuses).map(async (name) => {
      await writeFile(join(folder, name), name);
      return compress(join(folder, name), 5);
    }),
  );
  return { received, summary: summarize(await runBatch(backend, requests)) };
}

test.each([400, 413, 422, 500])("HTTP %i on a file does not stop the others, and names it", async (status) => {
  const { received, summary } = await batchOf({ "a.pdf": 200, "b.pdf": status, "c.pdf": 200 });
  expect(received).toEqual(["a.pdf", "b.pdf", "c.pdf"]);
  expect(summary.success).toBe(false);
  expect(summary.title).toBe("2 of 3 saved");
  expect(summary.message).toContain("b.pdf");
});

test.each([401, 402, 429])("HTTP %i stops the run, as every file would fail", async (status) => {
  const { received, summary } = await batchOf({ "a.pdf": 200, "b.pdf": status, "c.pdf": 200 });
  expect(received).toEqual(["a.pdf", "b.pdf"]);
  expect(summary.title).toBe("1 of 3 saved");
  expect(summary.message).toContain("1 not processed");
});

test("a password refusal on one file is not blamed on the key and does not stop the others", async () => {
  let calls = 0;
  const backend = await serve((request, response) => {
    if (request.method === "GET") return response.writeHead(404).end();
    if (++calls === 1) return response.writeHead(403).end();
    sendFile(response, "unlocked.pdf");
  });
  const request = removePassword(source, "x", true);
  const summary = summarize(await runBatch(backend, [request, request]));
  expect(summary.title).toBe("1 of 2 saved");
  expect(summary.message).toContain("permissions password");
  expect(summary.needsPreferences).toBe(false);
});

test.each([
  ["unreadable", async (path: string) => chmod(path, 0o000)],
  ["missing", async (path: string) => rm(path)],
])("an %s source file does not stop the others", async (_label, breakFile) => {
  const backend = await serve((request, response) => {
    if (request.method === "GET") return response.writeHead(404).end();
    sendFile(response, "report.pdf");
  });
  const broken = join(folder, "broken.pdf");
  await writeFile(broken, "x");
  await breakFile(broken);
  const summary = summarize(await runBatch(backend, [compress(broken, 5), compress(source, 5)]));
  expect(summary.title).toBe("1 of 2 saved");
  expect(summary.message).toContain("broken.pdf: The source file");
});

test("a dropped upload does not stop the other files", async () => {
  let calls = 0;
  const backend = await serve((request, response) => {
    if (request.method === "GET") return response.writeHead(404).end();
    if (++calls === 1) return request.socket.destroy();
    sendFile(response, "report.pdf");
  });
  const summary = summarize(await runBatch(backend, [compress(source, 5), compress(source, 5)]));
  expect(summary.title).toBe("1 of 2 saved");
});

test("cancelling keeps the earlier failures visible", async () => {
  const controller = new AbortController();
  let calls = 0;
  const backend = await serve((request, response) => {
    if (request.method === "GET") return response.writeHead(404).end();
    if (++calls === 1) return response.writeHead(422).end();
    controller.abort();
  });
  const requests = [compress(source, 5), compress(source, 5)];
  const summary = summarize(await runBatch(backend, requests, { signal: controller.signal }));
  expect(summary.title).toBe("Cancelled");
  expect(summary.message).toContain("report.pdf");
});

test("a disabled tool is explained once, without a file count", async () => {
  const backend = await serve((_request, response) =>
    response.end(JSON.stringify({ "compress-pdf": { enabled: false, reason: "CONFIG" } })),
  );
  const summary = summarize(await runBatch(backend, [compress(source, 5), compress(source, 5), compress(source, 5)]));
  expect(summary.message).toBe("This tool is disabled on your server by its configuration.");
});

test("the unredacted warning survives a later failure", async () => {
  const { summary } = await batchOf({ "a.pdf": 200, "b.pdf": 422 }, "0");
  expect(summary.success).toBe(false);
  expect(summary.message).toContain("text not redacted: a-compressed.pdf");
});

test("a cancelled run sends nothing more and is reported as cancelled", async () => {
  let posts = 0;
  const controller = new AbortController();
  const backend = await serve((request) => {
    if (request.method === "POST") posts++;
    controller.abort();
  });
  const outcome = await runBatch(backend, [compress(source, 5), compress(source, 5)], { signal: controller.signal });
  expect(posts).toBe(0);
  expect(summarize(outcome).title).toBe("Cancelled");
});

test.each([
  ["a login page", "text/html", "<html>"],
  ["an empty file", "application/pdf", ""],
  ["the unchanged upload instead of a PDF", "application/pdf", "Plain text document"],
])("refuses %s as a result", async (_label, type, content) => {
  const backend = await serve((_request, response) => {
    response.writeHead(200, { "Content-Type": type });
    response.end(content);
  });
  await failure(runTool(backend, compress(source, 5)));
  expect(await readdir(folder)).toEqual(["report.pdf"]);
});

test("saves nothing when the download is cut", async () => {
  const backend = await serve((_request, response) => {
    response.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": "100" });
    response.write("partial", () => response.destroy());
  });
  await failure(runTool(backend, compress(source, 5)));
  expect(await readdir(folder)).toEqual(["report.pdf"]);
});

test("explains an unreachable server", async () => {
  const backend = await serve(() => undefined);
  await new Promise((resolve) => servers[0].close(resolve));
  const error = await failure(runTool(backend, compress(source, 5)));
  expect(error.message).toContain("Cannot reach");
});

test("separates a timeout from a cancellation", async () => {
  const backend = await serve(() => undefined);
  const timeout = await failure(runTool(backend, compress(source, 5), { timeoutMs: 50 }));
  expect(timeout.message).toContain("too long");
  expect(timeout.options.cancelled).toBeUndefined();

  const controller = new AbortController();
  const pending = failure(runTool(backend, compress(source, 5), { signal: controller.signal }));
  controller.abort();
  expect((await pending).options.cancelled).toBe(true);
});

test.each([
  ["blocks a disabled tool", 200, { "url-to-pdf": { enabled: false, reason: "CONFIG" } }, true],
  ["accepts an enabled tool", 200, { "url-to-pdf": { enabled: true, reason: null } }, false],
  ["accepts an unknown tool", 200, {}, false],
  ["continues when the route is refused", 401, {}, false],
  ["continues when the answer is not JSON", 200, undefined, false],
])("availability: %s", async (_label, status, body, blocked) => {
  const backend = await serve((_request, response) => {
    response.writeHead(status);
    response.end(body ? JSON.stringify(body) : "<html>");
  });
  const check = assertToolAvailable(backend, "url-to-pdf");
  if (blocked) await expect(check).rejects.toThrow("disabled");
  else await expect(check).resolves.toBeUndefined();
});
