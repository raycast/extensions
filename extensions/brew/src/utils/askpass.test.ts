import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Stands in for the dialog: answers the way osascript does, with the bare text
// when asked for `text returned`, and the whole record otherwise.
const FAKE_OSASCRIPT = `#!/bin/sh
case "$*" in
  *"text returned of"*) printf '%s\\n' "$FAKE_PASSWORD" ;;
  *) printf 'button returned:OK, text returned:%s\\n' "$FAKE_PASSWORD" ;;
esac
`;

let bin: string;

beforeAll(() => {
  bin = mkdtempSync(join(tmpdir(), "brew-askpass-"));
  writeFileSync(join(bin, "osascript"), FAKE_OSASCRIPT);
  chmodSync(join(bin, "osascript"), 0o755);
});
afterAll(() => rmSync(bin, { recursive: true, force: true }));

const ask = (password: string) =>
  execFileSync("/bin/sh", [join(__dirname, "../../assets/askpass.sh")], {
    env: { PATH: `${bin}:/usr/bin:/bin`, FAKE_PASSWORD: password },
    encoding: "utf8",
  });

describe("askpass.sh", () => {
  it.each([
    ["plain", "example"],
    ["a colon", "exam:ple:1"],
    ["a backslash", "exam\\nple\\\\1"],
    ["repeated and outer spaces", " exam  ple "],
    ["a wildcard", "* example"],
    ["quotes and a dollar sign", `ex"am'p$HOME`],
    ["a leading dash", "-n example"],
  ])("hands sudo a password with %s unchanged", (_, password) => {
    expect(ask(password)).toBe(`${password}\n`);
  });
});
