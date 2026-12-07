// Builds the extension and adds it to Raycast in one go (`npm run install-local`).
// `ray develop` installs the extension, then keeps watching for changes; this stops it as
// soon as the extension is built, and Raycast keeps it installed.
import { spawn } from "node:child_process";

const READY = "built extension successfully";
const TIMEOUT_MS = 5 * 60 * 1000;

const ray = spawn(
  "npx",
  ["ray", "develop", "--non-interactive", "--exit-on-error"],
  {
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let installed = false;

const finish = (code, message) => {
  clearTimeout(timer);
  if (message) console.log(message);
  if (ray.exitCode === null) ray.kill("SIGINT");
  process.exitCode = code;
};

const timer = setTimeout(
  () => finish(1, "Timed out waiting for Raycast. Is Raycast running?"),
  TIMEOUT_MS,
);

for (const stream of [ray.stdout, ray.stderr]) {
  stream.on("data", (chunk) => {
    const text = chunk.toString();
    process.stdout.write(text);
    if (!installed && text.includes(READY)) {
      installed = true;
      finish(
        0,
        "Installed in Raycast. Set its alias under Raycast Settings → Extensions → Folmatic (f).",
      );
    }
  });
}

ray.on("exit", (code) => {
  if (!installed)
    finish(code || 1, "ray develop stopped before the extension was built.");
});
