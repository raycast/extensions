// Keeps the promise that counts never leave this Mac. Fails if the source gains any way
// to reach a network: a new import, a web request, or an unexpected program to run.
import { readdirSync, readFileSync } from "fs";
import { join } from "path";

const IMPORTS = new Set([
  "@raycast/api",
  "@raycast/utils",
  "react",
  "pdfkit",
  "child_process",
  "fs",
  "os",
  "path",
  "util",
]);
const FROM_UTILS = new Set(["executeSQL", "showFailureToast", "useCachedState", "usePromise"]);
const PROGRAMS = new Set(["/bin/launchctl", "/usr/bin/tccutil"]);
const BANNED =
  /\b(fetch|XMLHttpRequest|WebSocket|EventSource|useFetch|sendBeacon|Clipboard\.(copy|paste)|AI\.ask|OAuth)\b|https?:\/\/(?!www\.(apple|w3)\.(com|org)\/)/;

const problems = [];
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)],
  );

for (const file of files("src")) {
  const code = readFileSync(file, "utf8");
  for (const [, names, from] of code.matchAll(/import\s+([^;]*?)\s*from\s+"([^"]+)"/g)) {
    if (!from.startsWith(".") && !IMPORTS.has(from)) problems.push(`${file}: imports ${from}`);
    if (from === "@raycast/utils")
      for (const name of names.match(/\w+/g) ?? [])
        if (!FROM_UTILS.has(name)) problems.push(`${file}: uses ${name} from @raycast/utils`);
  }
  if (/\brequire\(|\bimport\(/.test(code)) problems.push(`${file}: loads code while running`);
  for (const [, program] of code.matchAll(/\brun\(\s*"([^"]+)"/g))
    if (!PROGRAMS.has(program)) problems.push(`${file}: runs ${program}`);
  code.split("\n").forEach((line, i) => {
    if (BANNED.test(line)) problems.push(`${file}:${i + 1}: ${line.trim()}`);
  });
}

const native = readFileSync("native/counter.c", "utf8");
const blocks = native.indexOf("sandbox_init(kSBXProfileNoNetwork");
if (blocks < 0 || blocks > native.indexOf("CGEventTapCreate("))
  problems.push("counter.c: networking is not blocked first");
if (/<(sys\/socket|netdb|netinet|CFNetwork|Network|curl)/.test(native)) problems.push("counter.c: includes networking");

const { commands, tools } = JSON.parse(readFileSync("package.json", "utf8"));
if (tools?.length || commands.length !== 4) problems.push("package.json: new commands or AI tools need a privacy look");

if (problems.length) {
  console.error(`Counts could leave this Mac:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("Local only: no network access in the extension or the counter.");
