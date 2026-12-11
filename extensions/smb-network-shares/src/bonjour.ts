import { spawn } from "child_process";
import { DraftServer, newServerId } from "./types";

function run(
  cmd: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: error.message, code: 1 });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

function parseBrowseLine(line: string): string | null {
  if (!line.includes("_smb._tcp")) return null;
  const parts = line.trim().split(/\s+/);
  const addIdx = parts.findIndex((p) => p === "Add");
  if (addIdx < 0) return null;
  const typeIdx = parts.findIndex((p) => p.startsWith("_smb._tcp"));
  if (typeIdx < 0 || typeIdx + 1 >= parts.length) return null;
  const name = parts
    .slice(typeIdx + 1)
    .join(" ")
    .trim();
  return name || null;
}

async function resolveSmbInstance(instanceName: string): Promise<string | null> {
  const { stdout } = await run("/usr/bin/dns-sd", ["-L", instanceName, "_smb._tcp", "local."], 2000);
  const m = stdout.match(/can be reached at\s+([^\s:]+)/i);
  if (m) {
    return m[1].replace(/\.$/, "");
  }
  return null;
}

/**
 * Browse LAN for _smb._tcp, calling onServer as each instance is resolved
 * (does not wait for the full browse window before surfacing results).
 */
export function browseSmbServersStream(
  onServer: (server: DraftServer) => void,
  options?: { browseMs?: number; signal?: AbortSignal },
): Promise<void> {
  const browseMs = options?.browseMs ?? 3000;
  const signal = options?.signal;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    const browse = spawn("/usr/bin/dns-sd", ["-B", "_smb._tcp", "local."], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const seen = new Set<string>();
    const pending = new Set<Promise<void>>();
    let buffer = "";
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        browse.kill("SIGTERM");
      } catch {
        /* ignore */
      }
      Promise.allSettled([...pending]).then(() => resolve());
    };

    const onAbort = () => finish();
    signal?.addEventListener("abort", onAbort, { once: true });

    const handleName = (name: string) => {
      const key = name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const work = (async () => {
        const host = (await resolveSmbInstance(name)) || `${name.replace(/\s+/g, "-")}.local`;
        if (signal?.aborted) return;
        onServer({ id: newServerId(), label: name, host, origin: "discovered" });
      })();
      pending.add(work);
      work.finally(() => pending.delete(work));
    };

    browse.stdout.on("data", (d) => {
      buffer += d.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const name = parseBrowseLine(line);
        if (name) handleName(name);
      }
    });

    browse.on("error", (err) => {
      if (!settled) {
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      }
    });

    setTimeout(finish, browseMs);
  });
}
