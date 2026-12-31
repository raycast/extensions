// Asks for the device address and password, then runs the device tests.
// The password stays in memory: it is not printed, saved, or put in the arguments.
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

if (!process.stdin.isTTY) {
  console.error("Run this in a terminal, or set BUSY_BAR_HOST and BUSY_BAR_PASSWORD and run npm test.");
  process.exit(1);
}

let isHidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!isHidden) process.stdout.write(chunk);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
prompt.on("SIGINT", () => process.exit(130));

console.log("This test changes the display and plays sounds on your BUSY Bar.");
const host = (await prompt.question("Device address [busybar.local]: ")).trim() || "busybar.local";
process.stdout.write("Password (hidden, empty for a USB connection): ");
isHidden = true;
const password = (await prompt.question("")).trim();
prompt.close();
console.log("\n");

const { status } = spawnSync(
  process.execPath,
  [
    "node_modules/vitest/vitest.mjs",
    "run",
    "tests/device.integration.test.ts",
    "--reporter=verbose",
    "--reporter=json",
    "--outputFile.json=evidence/device-test.json",
  ],
  { stdio: "inherit", env: { ...process.env, BUSY_BAR_HOST: host, BUSY_BAR_PASSWORD: password } },
);
process.exit(status ?? 1);
