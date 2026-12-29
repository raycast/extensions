import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Raycast opens the actions of the toast on screen, such as Cancel, with ⌘T. An action in the view that has the
// same shortcut wins, so ⌘T on "Upgrading jq…" ran the upgrade in Terminal as well instead of offering Cancel.
it("leaves ⌘T to Raycast's toast menu", () => {
  const src = join(__dirname, "..");
  const files = globSync("**/*.{ts,tsx}", { cwd: src }).filter((file) => !file.includes(".test."));
  const shortcuts = files.flatMap((file) =>
    [...readFileSync(join(src, file), "utf8").matchAll(/\{[^{}]*\bmodifiers:[^{}]*\}/g)].map(([shortcut]) => {
      const modifiers = /modifiers: \[([^\]]*)\]/.exec(shortcut)?.[1].replace(/["\s]/g, "");
      return `${modifiers}+${/key: "(\w+)"/.exec(shortcut)?.[1]}`;
    }),
  );
  expect(shortcuts).toContain("cmd+i");
  expect(shortcuts).not.toContain("cmd+t");
});
