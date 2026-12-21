// Node has no Raycast loader. Exercise the generated Swift entry point with Raycast's JSON argv format.
import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { promisify } from "node:util";

const root = path.resolve(import.meta.dirname, "..");
export const binary = [
  "assets/compiled_raycast_swift/swift",
  "assets/compiled_raycast_swift/swift/DeepWorkFocusDaemon",
  "swift/.build/debug/DeepWorkFocusDaemon",
]
  .map((file) => path.join(root, file))
  .find((file) => statSync(file, { throwIfNoEntry: false })?.isFile());

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "swift:../swift") return { url: import.meta.url, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

async function call(name: string, ...args: string[]) {
  if (!binary) throw new Error("Build the Swift package before running daemon integration tests.");
  const { stdout } = await promisify(execFile)(binary, [name, ...args.map((arg) => JSON.stringify(arg))], {
    timeout: 5000,
  });
  return JSON.parse(stdout);
}

export const checkPermissions = () => call("checkPermissions");
export const startDaemon = (dir: string, id: string) => call("startDaemon", dir, id);
export const recoverDaemon = (dir: string, id: string) => call("recoverDaemon", dir, id);
