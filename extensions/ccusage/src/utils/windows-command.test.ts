import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { resolveWindowsCommand } from "./windows-command";

const mockFiles = new Map<string, string>();
jest.mock("fs", () => ({
  existsSync: (file: string) => mockFiles.has(file),
  readFileSync: (file: string) => mockFiles.get(file),
}));

const args = ["--yes", "ccusage@latest", "daily", "--json"];
const nodeDir = "C:\\Program Files\\nodejs";
const npmDir = "C:\\Users\\me\\AppData\\Roaming\\npm";
const searchPath = `C:\\Windows;${nodeDir};${npmDir}`;

const install = (...files: string[]) => files.forEach((file) => mockFiles.set(file, ""));

// The last line of the shim npm writes for a global install
const shim = (script: string) => `@ECHO off\r\nendLocal & "%_prog%"  "%dp0%\\${script}" %*\r\n`;

describe("resolveWindowsCommand", () => {
  beforeEach(() => mockFiles.clear());

  it("runs the npx script with Node, with each argument kept separate", () => {
    install(`${nodeDir}\\npx.cmd`, `${nodeDir}\\node.exe`, `${nodeDir}\\node_modules\\npm\\bin\\npx-cli.js`);

    expect(resolveWindowsCommand("npx", args, searchPath)).toEqual({
      file: `${nodeDir}\\node.exe`,
      args: [`${nodeDir}\\node_modules\\npm\\bin\\npx-cli.js`, ...args],
    });
  });

  it.each(["C:\\tools & more", "C:\\a|b^c", "C:\\%PATH%!"])(
    "passes a custom path under %s through untouched",
    (directory) => {
      install(`${directory}\\npx.cmd`, `${directory}\\node.exe`, `${directory}\\node_modules\\npm\\bin\\npx-cli.js`);

      expect(resolveWindowsCommand(`${directory}\\npx.cmd`, [], searchPath)).toEqual({
        file: `${directory}\\node.exe`,
        args: [`${directory}\\node_modules\\npm\\bin\\npx-cli.js`],
      });
    },
  );

  it("accepts a custom path without an extension", () => {
    install(`${nodeDir}\\npx.cmd`, `${nodeDir}\\node.exe`, `${nodeDir}\\node_modules\\npm\\bin\\npx-cli.js`);

    expect(resolveWindowsCommand(`${nodeDir}\\npx`, [], "").file).toBe(`${nodeDir}\\node.exe`);
  });

  it("reads the script of a global install from its shim", () => {
    mockFiles.set(`${npmDir}\\ccusage.cmd`, shim("node_modules\\ccusage\\src\\cli.js"));
    install(`${npmDir}\\node_modules\\ccusage\\src\\cli.js`, `${nodeDir}\\node.exe`);

    expect(resolveWindowsCommand("ccusage", ["daily"], searchPath)).toEqual({
      file: `${nodeDir}\\node.exe`,
      args: [`${npmDir}\\node_modules\\ccusage\\src\\cli.js`, "daily"],
    });
  });

  it("runs an executable directly", () => {
    install(`${nodeDir}\\npx.exe`);

    expect(resolveWindowsCommand("npx", args, searchPath)).toEqual({ file: `${nodeDir}\\npx.exe`, args });
  });

  it("reports a command that is not installed", () => {
    expect(() => resolveWindowsCommand("npx", args, searchPath)).toThrow(/Could not find "npx"/);
  });

  it("refuses a shim whose target it cannot tell, rather than using a shell", () => {
    mockFiles.set(`${npmDir}\\ccusage.cmd`, "@ECHO off\r\nstart something %*\r\n");

    expect(() => resolveWindowsCommand("ccusage", [], searchPath)).toThrow(/Could not work out/);
  });
});
