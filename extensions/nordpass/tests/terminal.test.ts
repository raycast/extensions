import { describe, expect, it } from "vitest";
import { buildTerminalShellCommand, escapeAppleScriptString, quotePosixArg } from "../src/lib/terminal";

describe("terminal quoting helpers", () => {
  it("quotes POSIX args with spaces, quotes, and command substitution characters", () => {
    expect(quotePosixArg("/opt/homebrew/bin/np")).toBe("'/opt/homebrew/bin/np'");
    expect(quotePosixArg("/Users/a b/it's/$(whoami)/np")).toBe("'/Users/a b/it'\\''s/$(whoami)/np'");
  });

  it("escapes backslashes and double quotes for AppleScript string literals", () => {
    expect(escapeAppleScriptString('say "hi" \\ test')).toBe('say \\"hi\\" \\\\ test');
  });

  it("builds shell commands and appends && exit only when closeOnExit is true", () => {
    expect(buildTerminalShellCommand(["/opt/homebrew/bin/np", "signin"])).toBe("'/opt/homebrew/bin/np' 'signin'");
    expect(buildTerminalShellCommand(["/opt/homebrew/bin/np", "signin"], { closeOnExit: true })).toBe(
      "'/opt/homebrew/bin/np' 'signin' && exit",
    );
  });
});
