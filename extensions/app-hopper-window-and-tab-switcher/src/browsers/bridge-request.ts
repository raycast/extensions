import { createConnection } from "node:net";
import path from "node:path";
import { parseBrowserProcess } from "./browser-process";

const MAX_BYTES = 1024 * 1024;

export function bridgeRequest(
  directory: string,
  label: "Firefox" | "Search",
  session: string,
  command: object,
  signal?: AbortSignal,
  timeout = 5000,
): Promise<unknown> {
  if (!/^[a-f0-9]{16}$/.test(session)) throw new Error(`Invalid ${label} session`);
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const socket = createConnection(path.join(directory, `${session}.sock`));
    const chunks: Buffer[] = [];
    let size = 0;
    let complete = false;
    function finish(error?: Error, data?: unknown) {
      if (complete) return;
      complete = true;
      signal?.removeEventListener("abort", cancel);
      socket.destroy();
      if (error) reject(error);
      else resolve(data);
    }
    const cancel = () => finish(signal!.reason);
    socket.setTimeout(timeout, () => finish(new Error(`${label} bridge timed out`)));
    socket.on("error", (error) => finish(error));
    socket.on("connect", () => socket.write(JSON.stringify(command) + "\n"));
    socket.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES) return finish(new Error(`${label} bridge response is too large`));
      chunks.push(chunk);
      if (!chunk.includes(10)) return;
      try {
        const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (result.error) finish(new Error(String(result.error)));
        else {
          const browserProcess = parseBrowserProcess(result.browserProcess);
          let data = result.data;
          if (Array.isArray(data)) data = data.map((window) => ({ ...window, browserProcess }));
          else if (data && typeof data === "object") data = { ...data, browserProcess };
          finish(undefined, data);
        }
      } catch {
        finish(new Error(`Invalid ${label} bridge response`));
      }
    });
    socket.on("end", () => {
      if (!complete) finish(new Error(`${label} bridge disconnected`));
    });
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}
