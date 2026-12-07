import { promisify } from "node:util";
import { beforeEach, expect, it, vi } from "vitest";
import { cachedAccess, signIn } from "../src/access";

const { run, check } = vi.hoisted(() => ({ run: vi.fn(), check: vi.fn() }));
vi.mock("node:child_process", () => ({
  execFile: Object.assign(() => {}, { [promisify.custom]: run }),
}));
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  access: check,
}));
beforeEach(() => {
  run.mockReset();
  check.mockReset().mockResolvedValue(undefined);
});
it("reads the existing application token without opening a browser", async () => {
  run.mockResolvedValue({ stdout: "header.payload.signature\n" });
  await expect(cachedAccess("https://tasks.example.test/")).resolves.toBe(
    "header.payload.signature",
  );
  expect(run.mock.calls).toEqual([
    [
      "/opt/homebrew/bin/cloudflared",
      ["access", "token", "--app", "https://tasks.example.test"],
      { timeout: 6000 },
    ],
  ]);
});
it.each(["", "non-token diagnostics"])(
  "requires an explicit login when the cache is empty or invalid",
  async (stdout) => {
    run.mockResolvedValue({ stdout });
    await expect(cachedAccess("https://tasks.example.test")).rejects.toThrow(
      "Check Connection",
    );
    expect(run).toHaveBeenCalledTimes(1);
  },
);
it("opens the provider only on explicit sign-in and suppresses token output", async () => {
  run.mockResolvedValue({ stdout: "" });
  await signIn("https://tasks.example.test");
  expect(run.mock.calls[0][1]).toEqual([
    "access",
    "login",
    "--quiet",
    "https://tasks.example.test",
  ]);
});
it("never includes subprocess output in errors", async () => {
  run.mockRejectedValue(new Error("a private Access credential"));
  await expect(cachedAccess("https://tasks.example.test")).rejects.toThrow(
    /^(?!.*private Access credential).*Check Connection/,
  );
  await expect(signIn("https://tasks.example.test")).rejects.toThrow(
    /^(?!.*private Access credential).*sign-in/,
  );
});
it("explains the dependency if cloudflared is missing", async () => {
  check.mockRejectedValue(new Error("ENOENT"));
  await expect(cachedAccess("https://tasks.example.test")).rejects.toThrow(
    "Install cloudflared",
  );
  expect(run).not.toHaveBeenCalled();
});
