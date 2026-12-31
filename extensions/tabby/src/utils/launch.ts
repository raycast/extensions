import { spawn } from "node:child_process";

export async function launchProfile(cli: string, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cli, ["profile", name], { detached: true, stdio: "ignore", windowsHide: true });

    // A cold start can keep Tabby running indefinitely. Only wait for early CLI failures.
    const timer = setTimeout(() => {
      child.unref();
      resolve();
    }, 500);

    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`Tabby exited with ${signal ?? `code ${code}`}`));
    });
  });
}
