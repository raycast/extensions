import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { execFile } from "child_process";
import { execCommand } from "./exec-async";

jest.mock("child_process", () => ({
  execFile: jest.fn((_file, _args, _options, done: (error: null, result: { stdout: string }) => void) =>
    done(null, { stdout: "ok" }),
  ),
}));
jest.mock("./exec-options", () => ({ getExecOptions: () => ({ env: { PATH: "/bin" }, timeout: 30000 }) }));
jest.mock("./windows-command", () => ({
  resolveWindowsCommand: (command: string, args: string[]) => ({ file: "node.exe", args: [command, ...args] }),
}));

const exec = execFile as unknown as jest.Mock;
const realPlatform = process.platform;
const setPlatform = (platform: NodeJS.Platform) => Object.defineProperty(process, "platform", { value: platform });
const npx = "/Program Files/nodejs/npx";

describe("execCommand", () => {
  afterEach(() => {
    setPlatform(realPlatform);
    exec.mockClear();
  });

  it("passes a path with spaces and its arguments without a shell", async () => {
    setPlatform("darwin");

    await expect(execCommand(npx, ["ccusage@latest", "daily"])).resolves.toEqual({ stdout: "ok" });

    const [file, args, options] = exec.mock.calls[0];
    expect([file, args]).toEqual([npx, ["ccusage@latest", "daily"]]);
    expect(options).not.toHaveProperty("shell");
  });

  it("runs what the Windows shim points to", async () => {
    setPlatform("win32");

    await execCommand(npx, ["daily"]);

    const [file, args, options] = exec.mock.calls[0];
    expect([file, args]).toEqual(["node.exe", [npx, "daily"]]);
    expect(options).toEqual(expect.objectContaining({ windowsHide: true, timeout: 30000 }));
  });
});
