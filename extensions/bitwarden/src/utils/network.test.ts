import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { get } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { download } from "./network";

jest.mock("node:https", () => ({ get: jest.fn() }));

it("removes an archive that fails verification before it can be extracted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bw-invalid-"));
  const path = join(directory, "bw.zip");
  const response = Object.assign(Readable.from([Buffer.from("invalid archive")]), { statusCode: 200, headers: {} });
  (get as jest.Mock).mockImplementationOnce((_url, onResponse) => {
    onResponse(response);
    return response;
  });
  try {
    await expect(download("https://example.com/bw.zip", path, { sha256: "0".repeat(64) })).rejects.toThrow(
      "checksum mismatch"
    );
    expect(existsSync(path)).toBe(false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
