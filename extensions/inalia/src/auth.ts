import { LocalStorage, OAuth, open } from "@raycast/api";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { z } from "zod";

const vault = new OAuth.PKCEClient({
  providerName: "Inalia",
  providerIcon: "inalia.png",
  providerId: "inalia-mcp",
  redirectMethod: OAuth.RedirectMethod.Web,
});
const issuer = "https://oauth.inalia.app/oauth";
const key = "oauth-client";
export async function disconnect() {
  await vault.removeTokens();
  await LocalStorage.removeItem(key);
}
async function grant(client: string, params: Record<string, string>) {
  const res = await fetch(`${issuer}/token`, {
    method: "POST",
    redirect: "error",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({ client_id: client, ...params }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("Session unavailable. Sign out of Inalia and reconnect.");
  const tokens = z
    .object({
      access_token: z.string(),
      refresh_token: z.string(),
      expires_in: z.number(),
      scope: z.string().optional(),
    })
    .parse(await res.json());
  await vault.setTokens(tokens);
  await LocalStorage.setItem(key, client);
  return tokens.access_token;
}

// Inalia permits loopback redirects, not Raycast's shared web callback. Bind only for the consent flow.
async function login() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Cannot open sign-in callback.");
    const redirect = `http://127.0.0.1:${addr.port}/callback`;
    const res = await fetch(`${issuer}/register`, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_name: "Inalia for Raycast",
        redirect_uris: [redirect],
        token_endpoint_auth_method: "none",
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error("Inalia could not register Raycast. Try again later.");
    const { client_id } = z.object({ client_id: z.string() }).parse(await res.json());
    const verifier = randomBytes(48).toString("base64url"),
      state = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      client_id,
      response_type: "code",
      redirect_uri: redirect,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "mcp:read mcp:write",
      state,
    });
    const code = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Sign-in timed out. Please try again.")), 180000);
      server.once("close", () => clearTimeout(timeout));
      server.on("request", (req, reply) => {
        const url = URL.parse(req.url ?? "/", redirect);
        if (
          !url ||
          req.method !== "GET" ||
          url.origin !== new URL(redirect).origin ||
          url.pathname !== "/callback" ||
          url.searchParams.get("state") !== state
        ) {
          reply.writeHead(400).end();
          return;
        }
        const code = url.searchParams.get("code");
        reply
          .writeHead(200, {
            "Content-Type": "text/plain",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          })
          .end(code ? "Return to Raycast to finish signing in." : "Authorization cancelled.");
        if (code) resolve(code);
        else reject(new Error("Authorization cancelled."));
      });
      open(`https://api.inalia.app/oauth/mcp/authorize?${query}`).catch(reject);
    });
    return await grant(client_id, {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
let pending: Promise<string> | undefined;
async function session(interactive: boolean) {
  const tokens = await vault.getTokens();
  if (tokens && !tokens.isExpired()) return tokens.accessToken;
  const client = await LocalStorage.getItem<string>(key);
  if (client && tokens?.refreshToken)
    return grant(client, { grant_type: "refresh_token", refresh_token: tokens.refreshToken });
  if (!interactive) throw new Error("Open Search Talks to sign in.");
  return login();
}
export function access(interactive = true) {
  return (pending ??= session(interactive).finally(() => {
    pending = undefined;
  }));
}
