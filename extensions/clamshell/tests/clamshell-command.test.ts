import { afterEach, describe, expect, it } from "vitest";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  EXIT_NO_RESULT,
  hasCommand,
  readState,
  runCommand,
} from "../src/clamshell-command";

const temporary: string[] = [];

/** A fake app bundle whose Contents/Helpers/clamshell is a shell script. */
async function fakeApp(script?: string) {
  const path = await mkdtemp(join(tmpdir(), "clamshell-command-test-"));
  temporary.push(path);
  if (script !== undefined) {
    await mkdir(join(path, "Contents", "Helpers"), { recursive: true });
    const tool = join(path, "Contents", "Helpers", "clamshell");
    await writeFile(tool, `#!/bin/sh\n${script}\n`);
    await chmod(tool, 0o755);
  }
  return path;
}

afterEach(async () => {
  await Promise.all(
    temporary.splice(0).map((path) => rm(path, { recursive: true })),
  );
});

describe("the bundled clamshell command", () => {
  it("is found only when the app ships it", async () => {
    expect(await hasCommand(await fakeApp("exit 0"))).toBe(true);
    expect(await hasCommand(await fakeApp())).toBe(false);
  });

  it("passes arguments and reads the line and exit code", async () => {
    const app = await fakeApp('echo "$1"; exit 0');
    expect(await runCommand(app, ["arm"])).toEqual({
      exitCode: 0,
      line: "arm",
    });
    const refused = await fakeApp(
      'echo "not armed: Mac too hot; let it cool, then try again"; exit 1',
    );
    expect(await runCommand(refused, ["arm"])).toEqual({
      exitCode: 1,
      line: "not armed: Mac too hot; let it cool, then try again",
    });
    const stopped = await fakeApp('echo "Clamshell is not running"; exit 3');
    expect(await runCommand(stopped, ["disarm"])).toEqual({
      exitCode: 3,
      line: "Clamshell is not running",
    });
  });

  it("reports no result when the command cannot start", async () => {
    const result = await runCommand(await fakeApp(), ["status"]);
    expect(result.exitCode).toBe(EXIT_NO_RESULT);
  });

  it("reads the state from status --json", async () => {
    const armed = await fakeApp(
      '[ "$1 $2" = "status --json" ] && echo \'{"running":true,"state":"armed"}\'',
    );
    expect((await readState(armed)).state).toBe("armed");
    const stopped = await fakeApp(
      'echo \'{"running":false,"state":"not-running"}\'; exit 3',
    );
    expect((await readState(stopped)).state).toBe("not-running");
    const pending = await fakeApp(
      'echo \'{"running":true,"state":"restore-pending"}\'',
    );
    expect((await readState(pending)).state).toBe("restore-pending");
  });

  it("gives no state for an unusable answer", async () => {
    expect((await readState(await fakeApp("echo armed"))).state).toBe(
      undefined,
    );
    expect(
      (await readState(await fakeApp('echo \'{"state":"sleeping"}\''))).state,
    ).toBe(undefined);
    const busy = await fakeApp(
      "echo 'Clamshell did not answer; try again in a moment'; exit 3",
    );
    const { state, result } = await readState(busy);
    expect(state).toBe(undefined);
    expect(result.line).toBe("Clamshell did not answer; try again in a moment");
  });
});
