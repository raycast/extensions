// npm run demo:on  — fills the development build with made-up chats for Store screenshots
// npm run demo:off — back to your own account
//
// Only touches <support folder>/demo. Your message store, signal-cli's keys and
// ~/.config/raycast-signal/config.json stay as they are. Store installs ignore the demo folder.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createDemo } from "../src/signal/demo.ts";
import { findSignalCli } from "../src/signal/setup.ts";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { name: string };
const supportPath = join(homedir(), "Library", "Application Support", "com.raycast.macos", "extensions", pkg.name);
const dir = join(supportPath, "demo");

switch (process.argv[2]) {
  case "on": {
    // The demo never runs signal-cli; the path is only shown in Manage Account.
    createDemo(dir, findSignalCli() ?? "/opt/homebrew/bin/signal-cli");
    console.log(`Demo mode on (${dir}).`);
    console.log("Open a Signal CLI command from the development build; run `npm run demo:off` when done.");
    break;
  }
  case "off": {
    const was = existsSync(dir);
    rmSync(dir, { recursive: true, force: true });
    console.log(was ? "Demo mode off." : "Demo mode was not on.");
    break;
  }
  default:
    console.error("usage: node scripts/demo.ts on|off");
    process.exit(2);
}
