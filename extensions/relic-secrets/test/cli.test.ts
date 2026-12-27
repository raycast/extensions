import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { assertSuccess, parseJson, RelicError, resolveCliPath, runCli } from "../src/lib/cli";

const FAKE = join(import.meta.dir, "fake-relic");

function errorOf(run: () => unknown): RelicError {
  try {
    run();
  } catch (error) {
    if (error instanceof RelicError) return error;
    throw error;
  }
  throw new Error("Expected a RelicError");
}

afterEach(() => {
  delete process.env.RELIC_API_KEY;
});

test("finds the CLI in the usual places, in order", () => {
  const installed = new Set(["/usr/local/bin/relic", "/home/a/.relic/bin/relic"]);
  const isExecutable = (path: string) => installed.has(path);
  expect(resolveCliPath("", "/home/a", isExecutable)).toBe("/usr/local/bin/relic");
  expect(resolveCliPath("~/.relic/bin/relic", "/home/a", isExecutable)).toBe(
    "/home/a/.relic/bin/relic",
  );
  expect(errorOf(() => resolveCliPath("", "/home/b", () => false)).kind).toBe("not_installed");
  expect(errorOf(() => resolveCliPath("relic", "/home/a", () => true)).message).toContain(
    "absolute",
  );
});

test("sends input over stdin and drops Relic tokens from the environment", async () => {
  process.env.RELIC_API_KEY = "token-from-parent";
  const { stdout } = await runCli(FAKE, ["secrets", "set", "KEY"], { input: "s3cret" });
  expect(stdout).toContain("args:secrets set KEY\nstdin:s3cret\nkey:\nhome:/");
});

test("reports a timeout and a missing executable", async () => {
  const timeout = await runCli(FAKE, ["sleep"], { timeoutMs: 50 }).catch((error) => error);
  expect(timeout.kind).toBe("timeout");
  const missing = await runCli("/nowhere/relic", []).catch((error) => error);
  expect(missing.kind).toBe("not_installed");
});

test("redacts the submitted value from an error", async () => {
  const result = await runCli(FAKE, ["fail"], { input: "s3cret" });
  const error = errorOf(() => assertSuccess(result, ["s3cret"]));
  expect(error.message).toBe("Error: [redacted]");
});

test("reads JSON below the first-run welcome text", () => {
  const stdout = '\n  relic v1.0.0\n\n[\n  { "id": "a" }\n]\n';
  expect(parseJson<unknown>({ exitCode: 0, stdout, stderr: "" })).toEqual([{ id: "a" }]);
});

test("never puts stdout in an error", () => {
  const error = errorOf(() => parseJson({ exitCode: 0, stdout: "s3cret", stderr: "" }));
  expect(error.message).not.toContain("s3cret");
});

test("classifies the CLI's errors", () => {
  const json = (code: string, message: string) => ({
    exitCode: 1,
    stdout: JSON.stringify({ error: { code, message } }),
    stderr: "",
  });
  const kind = (result: Parameters<typeof parseJson>[0]) => errorOf(() => parseJson(result)).kind;
  expect(kind(json("not_logged_in", "Not logged in."))).toBe("not_logged_in");
  expect(kind(json("failed", "No password set. Run `relic`."))).toBe("no_password");
  expect(kind(json("failed", "Server error"))).toBe("failed");
  expect(kind({ exitCode: 1, stdout: "", stderr: "error: unknown command 'get'" })).toBe(
    "outdated",
  );
});
