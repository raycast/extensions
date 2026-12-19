import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { COPY } from "../src/lib/constants";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

test("source does not write Grok Bot data, log, simulate keys, or call other services", async () => {
  const files = await listSources(SRC);
  assert.ok(files.length > 0);
  const forbidden = [
    /writeFile/,
    /appendFile/,
    /createWriteStream/,
    /truncate\(/,
    /unlink/,
    /mkdir/,
    /rename\(/,
    /copyFile/,
    /rmSync/,
    /\brm\(/,
    /osascript/,
    /AppleScript/,
    /keystroke/,
    /child_process/,
    /console\./,
    /telemetry/,
    /analytics/,
    /sentry/i,
    /posthog/i,
  ];

  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const pattern of forbidden) {
      assert.equal(pattern.test(source), false, `${path.relative(SRC, file)} matches ${pattern}`);
    }
    const urls = source.match(/https?:\/\/[^\s"'`)]+/g) ?? [];
    for (const url of urls) assert.equal(url, "https://grok.com/bot/download");
  }
});

test("the quick message success text is the HUD string", async () => {
  const perform = await readFile(path.join(SRC, "lib", "perform.ts"), "utf8");
  assert.match(perform, /showHUD\(COPY\.quickSent\)/);
  assert.equal(COPY.quickSent, "Message sent to Grok Bot");
  assert.doesNotMatch(perform, /slice\(0,\s*1000\)/);
  assert.match(await readFile(path.join(SRC, "chat-with-bot.tsx"), "utf8"), /COPY\.notInstalled/);
  assert.match(await readFile(path.join(SRC, "chat-with-bot.tsx"), "utf8"), /COPY\.unreadable/);
  assert.match(await readFile(path.join(SRC, "chat-with-bot.tsx"), "utf8"), /COPY\.addBot/);
});

async function listSources(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) return listSources(fullPath);
      if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) return [fullPath];
      return [];
    })
  );
  return files.flat();
}
