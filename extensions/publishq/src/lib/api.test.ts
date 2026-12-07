import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient, fileFromPath, postUrl, PublishQApiError, toApiError, unwrap } from "./api";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("toApiError", () => {
  it("uses the API's message and code", () => {
    const error = toApiError(401, { error: { status: 401, code: "api_key_expired", message: "API key expired." } });
    expect(error.message).toBe("API key expired.");
    expect(error.code).toBe("api_key_expired");
    expect(error.isAuthError).toBe(true);
  });

  it("treats a missing scope as a key problem", () => {
    expect(toApiError(403, { error: { code: "insufficient_scope", message: "x" } }).isAuthError).toBe(true);
    expect(toApiError(409, { error: { code: "post_not_editable", message: "x" } }).isAuthError).toBe(false);
  });

  it("spells out per-account validation errors", () => {
    const error = toApiError(400, {
      error: {
        code: "platform_validation_failed",
        message: "Validation failed for some platforms",
        details: {
          validationErrors: [
            { platform: "TWITTER", accountName: "@publishq", errors: ["Text is too long (max 280)"] },
            { platform: "INSTAGRAM", accountName: "publishq", errors: ["Instagram requires at least one media item"] },
          ],
        },
      },
    });
    expect(error.message).toBe(
      "@publishq: Text is too long (max 280); publishq: Instagram requires at least one media item",
    );
  });

  it("adds the field path of a request validation error", () => {
    const error = toApiError(400, {
      error: {
        code: "validation_failed",
        message: "Invalid UUID",
        details: { errors: [{ path: "accounts.0.accountId" }] },
      },
    });
    expect(error.message).toBe("Invalid UUID (accounts.0.accountId)");
  });

  it("falls back for bodies that are not API errors", () => {
    expect(toApiError(502, "Bad Gateway").message).toBe("Bad Gateway");
    expect(toApiError(500, undefined).message).toBe("Request failed with status 500");
  });
});

describe("createClient + unwrap", () => {
  it("sends the key as a bearer token and returns the data", async () => {
    const fetchMock = vi.fn<(request: Request) => Promise<Response>>(async () => json({ accounts: [] }));
    const client = createClient("pq_live_abc", fetchMock);

    await expect(unwrap(client.accounts.list())).resolves.toEqual({ accounts: [] });
    const request = fetchMock.mock.calls[0][0];
    expect(request.url).toBe("https://publishq.com/api/v1/accounts");
    expect(request.headers.get("Authorization")).toBe("Bearer pq_live_abc");
  });

  it("throws the API error instead of returning it", async () => {
    const fetchMock = vi.fn(async () => json({ error: { code: "invalid_api_key", message: "Invalid API key" } }, 401));
    const error = await unwrap(createClient("k", fetchMock).accounts.list()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PublishQApiError);
    expect((error as PublishQApiError).message).toBe("Invalid API key");
    expect((error as PublishQApiError).isAuthError).toBe(true);
  });

  it("repeats ids when listing media for posts", async () => {
    const fetchMock = vi.fn<(request: Request) => Promise<Response>>(async () => json({ media: [], pagination: {} }));
    await unwrap(createClient("k", fetchMock).media.list({ ids: ["a", "b"], limit: 2 }));
    const url = new URL(fetchMock.mock.calls[0][0].url);
    expect(url.searchParams.getAll("ids")).toEqual(["a", "b"]);
  });
});

describe("fileFromPath", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "publishq-raycast-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("names and types the file from its path", async () => {
    const filePath = path.join(dir, "photo.JPG");
    await writeFile(filePath, Buffer.from([0xff, 0xd8, 0xff]));
    const file = await fileFromPath(filePath);
    expect(file.name).toBe("photo.JPG");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBe(3);
  });

  it("refuses unsupported files", async () => {
    const filePath = path.join(dir, "notes.pdf");
    await writeFile(filePath, "x");
    await expect(fileFromPath(filePath)).rejects.toThrow("notes.pdf");
  });
});

describe("postUrl", () => {
  it("deep-links to the post in the app", () => {
    expect(postUrl("abc")).toBe("https://publishq.com/app/posts?post=abc");
  });
});
