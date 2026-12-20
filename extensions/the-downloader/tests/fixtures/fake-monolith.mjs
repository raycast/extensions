#!/usr/bin/env node
// A stand-in for monolith in tests: after FAKE_HANG_MS (default 0) it writes `<html>` to the --output name in its
// working folder, as monolith does when it is run inside the output's folder.
import fs from "node:fs";

process.on("SIGTERM", () => process.exit(143));

const args = process.argv.slice(2);
const output = args[args.indexOf("--output") + 1];
const hang = Number(process.env.FAKE_HANG_MS || 0);
if (hang > 0) await new Promise((resolve) => setTimeout(resolve, hang));
fs.writeFileSync(output, "<html></html>\n");
process.exit(0);
