import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Transfer the preference without putting it in the Swift bridge's process arguments or a file. */
export async function withViewerToken<T>(
  token: string,
  launch: (socketPath: string) => Promise<T>,
): Promise<T> {
  if (!token) return launch("");
  if (!/^[!-~]{1,8192}$/.test(token)) {
    throw new Error(
      "The MCP Bearer Token must contain only ASCII characters without spaces (up to 8192 characters).",
    );
  }

  // mkdtemp creates an owner-only directory. The socket never stores the token on disk.
  const directory = await mkdtemp(join(tmpdir(), "hkm-"));
  const socketPath = join(directory, "s");
  let consumed = false;
  const server = createServer((socket) => {
    socket.on("error", () => socket.destroy());
    if (consumed) return socket.destroy();
    consumed = true;
    socket.setTimeout(2000, () => socket.destroy());
    socket.end(token, "utf8");
    server.close();
  });
  // The viewer runs until the window quits. Don't leave an unused listener open that long.
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () =>
    rm(directory, { recursive: true, force: true }).catch(() => undefined);
  server.once("close", () => {
    if (timeout) clearTimeout(timeout);
    void cleanup();
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.on("error", reject);
      server.listen(socketPath, resolve);
    });
    timeout = setTimeout(() => server.close(), 5000);
    return await launch(socketPath);
  } finally {
    if (timeout) clearTimeout(timeout);
    if (server.listening) server.close();
    await cleanup();
  }
}
