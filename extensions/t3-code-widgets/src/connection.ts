import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Rpc, Session } from "./rpc";

const home = process.env.T3CODE_HOME || join(homedir(), ".t3");
const label = "Raycast · T3 Code";
const readScope = "orchestration:read";

export interface Identity {
  environmentId: string;
  label: string;
}
export interface Peer extends Identity {
  urls?: string[];
  status?: string;
}

async function identify(origin: string): Promise<Identity> {
  const response = await fetch(origin + "/.well-known/t3/environment", {
    signal: AbortSignal.timeout(3000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Cannot reach T3 Code");
  const info = (await response.json()) as Identity;
  if (!info.environmentId || !info.label) throw new Error("Invalid T3 environment");
  return { environmentId: info.environmentId, label: info.label };
}

export async function localEnvironment() {
  const { port } = JSON.parse(await readFile(join(home, "userdata/server-runtime.json"), "utf8"));
  if (!Number.isInteger(port)) throw new Error("Start T3 Code");
  const origin = "http://127.0.0.1:" + port;
  const identity = await identify(origin);
  const expected = await readFile(join(home, "userdata/environment-id"), "utf8");
  if (identity.environmentId !== expected.trim()) throw new Error("Unexpected T3 server");
  return { ...identity, origin };
}

export async function issueSession(origin: string, pairing = false): Promise<Session> {
  const ttl = pairing ? 45 : 8 * 3600;
  const args = [
    "auth",
    "session",
    "issue",
    "--scope",
    readScope,
    "--scope",
    pairing ? "access:write" : "access:read",
    "--ttl",
    ttl + "s",
    "--label",
    label,
    "--token-only",
  ];
  const { stdout } = await promisify(execFile)(join(home, "bin/t3"), args, { timeout: 6000 });
  return { origin, token: stdout.trim(), expires: Date.now() + ttl * 1000 };
}

// Pairing is only invoked by the Connect action. The temporary local session can
// request a code through the link. The saved remote session can only read.
export async function connectPeer(id: string): Promise<Session> {
  const local = await localEnvironment();
  const session = await issueSession(local.origin, true);
  const reply = await new Promise<Peer & { credential?: string }>((resolve, reject) => {
    new Rpc(
      session,
      (rpc) => {
        rpc
          .request<Peer & { credential?: string }>("peerLinks.pairClient", { environmentId: id }, 15000)
          .then(resolve, reject)
          .finally(() => rpc.close());
      },
      () => reject(new Error("Cannot reach the local T3 server")),
    );
  });
  if (reply.environmentId !== id || !reply.credential) throw new Error("Check the full-access link in T3 Code.");
  const origin = await Promise.any(
    (reply.urls ?? []).map(async (address) => {
      const url = new URL(address);
      if (url.protocol !== "https:" || (await identify(url.origin)).environmentId !== id) throw new Error();
      return url.origin;
    }),
  ).catch(() => {
    throw new Error("No verified HTTPS address for this environment.");
  });
  const response = await fetch(origin + "/oauth/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: reply.credential,
      subject_token_type: "urn:t3:params:oauth:token-type:environment-bootstrap",
      requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
      scope: readScope,
      client_label: label,
    }),
  });
  if (!response.ok) throw new Error("The remote environment declined pairing.");
  const data = (await response.json()) as { access_token: string; expires_in: number; scope: string };
  if (!data.access_token || data.scope !== readScope || !(data.expires_in > 0))
    throw new Error("Invalid read session.");
  return { origin, token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
}
