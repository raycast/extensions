import { afterEach, describe, expect, it } from "@jest/globals";
import { buildWindowsInvocation } from "./windows-command";

const args = ["--yes", "ccusage@latest", "daily", "--json", "--sections", "daily,weekly,monthly"];

describe("buildWindowsInvocation", () => {
  const realComSpec = process.env.ComSpec;
  afterEach(() => {
    if (realComSpec === undefined) delete process.env.ComSpec;
    else process.env.ComSpec = realComSpec;
  });

  it("runs the command line through cmd.exe with the executable quoted", () => {
    delete process.env.ComSpec;

    expect(buildWindowsInvocation("npx", args)).toEqual({
      file: "cmd.exe",
      args: ["/d", "/s", "/c", '""npx" --yes ccusage@latest daily --json --sections daily,weekly,monthly"'],
    });
  });

  it("uses the system ComSpec when it is set", () => {
    process.env.ComSpec = "C:\\Windows\\System32\\cmd.exe";

    expect(buildWindowsInvocation("npx", []).file).toBe("C:\\Windows\\System32\\cmd.exe");
  });

  it.each([
    ["spaces and parentheses", "C:\\Program Files (x86)\\nodejs\\npx.cmd"],
    ["an ampersand", "C:\\tools & more\\npx.cmd"],
    ["a pipe", "C:\\a|b\\npx.cmd"],
    ["a caret", "C:\\a^b\\npx.cmd"],
    ["redirects", "C:\\a<b>c\\npx.cmd"],
  ])("keeps a path with %s inside one pair of quotes", (_name, command) => {
    const commandLine = buildWindowsInvocation(command, ["daily"]).args[3];

    expect(commandLine).toBe(`""${command}" daily"`);
  });

  it.each([
    ["a double quote", 'C:\\a"b\\npx.cmd'],
    ["a percent sign", "C:\\%PATH%\\npx.cmd"],
    ["an exclamation mark", "C:\\a!b\\npx.cmd"],
    ["a newline", "C:\\a\nb\\npx.cmd"],
    ["an empty path", ""],
  ])("rejects a command path with %s", (_name, command) => {
    expect(() => buildWindowsInvocation(command, args)).toThrow(/cannot be passed safely/);
  });

  it.each(["daily & calc", "--json|more", "$(x)", "a b", '"quoted"', "%PATH%"])("rejects the argument %j", (arg) => {
    expect(() => buildWindowsInvocation("npx", [arg])).toThrow(/Refusing to run ccusage/);
  });
});
