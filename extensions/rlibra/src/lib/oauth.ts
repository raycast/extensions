import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";

import { UI } from "./strings";

export const OAUTH_CLIENT_ID = "012168bedd6b40e1895800422b07c456";
export const OAUTH_AUTHORIZE_URL = "https://2libra.com/oauth/authorize";
export const OAUTH_TOKEN_URL = "https://2libra.com/api/oauth/token";
export const OAUTH_REDIRECT_PORT = 17654;
export const OAUTH_CALLBACK_PATH = "/oauth/callback";
export const OAUTH_SCOPES = [
  "profile",
  "read",
  "interact",
  "read:economy",
  "write:economy",
] as const;

const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

export interface PkcePair {
  verifier: string;
  challenge: string;
}

export interface LoopbackServer {
  redirectUri: string;
  waitForCode(expectedState: string): Promise<string>;
  close(): void;
}

function toBase64Url(buffer: Buffer): string {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function createState(): string {
  return toBase64Url(randomBytes(32));
}

export function createPkcePair(): PkcePair {
  const verifier = toBase64Url(randomBytes(48));
  const challenge = toBase64Url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function buildAuthorizationUrl(params: {
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(OAUTH_AUTHORIZE_URL);
  url.searchParams.set("client_id", OAUTH_CLIENT_ID);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", OAUTH_SCOPES.join(" "));
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function escapeHtml(value: string): string {
  const escapes: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(
    /[&<>"']/g,
    (character) => escapes[character] ?? character,
  );
}

function callbackPage(title: string, message: string): string {
  return `<!doctype html>
<html lang="${escapeHtml(UI.oauth.htmlLang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: Canvas; color: CanvasText; }
    main { max-width: 420px; padding: 32px; text-align: center; }
    h1 { font-size: 22px; margin: 0 0 12px; }
    p { margin: 0; line-height: 1.6; opacity: 0.78; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
  </main>
</body>
</html>`;
}

function sendHtml(
  response: ServerResponse,
  status: number,
  title: string,
  message: string,
): void {
  response.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "close",
  });
  response.end(callbackPage(title, message));
}

function listen(port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer();

    const onError = (error: Error) => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolve(server);
    };

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "127.0.0.1");
  });
}

export async function startLoopbackServer(): Promise<LoopbackServer> {
  let server: Server;

  try {
    server = await listen(OAUTH_REDIRECT_PORT);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EADDRINUSE") {
      throw new Error(UI.oauth.serverStartFailed);
    }
    server = await listen(0);
  }

  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error(UI.oauth.serverAddressUnavailable);
  }

  const redirectUri = `http://127.0.0.1:${address.port}${OAUTH_CALLBACK_PATH}`;
  let cancelWait: (() => void) | undefined;

  return {
    redirectUri,
    waitForCode(expectedState: string): Promise<string> {
      return new Promise((resolve, reject) => {
        let settled = false;

        const finish = (error?: Error, code?: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          server.removeListener("request", onRequest);
          cancelWait = undefined;
          if (error) reject(error);
          else resolve(code ?? "");
        };

        const onRequest = (
          request: IncomingMessage,
          response: ServerResponse,
        ) => {
          try {
            const url = new URL(request.url ?? "/", "http://127.0.0.1");
            if (
              request.method !== "GET" ||
              url.pathname !== OAUTH_CALLBACK_PATH
            ) {
              response.writeHead(404, {
                "Content-Type": "text/plain; charset=utf-8",
              });
              response.end("Not Found");
              return;
            }

            const state = url.searchParams.get("state");
            const error = url.searchParams.get("error");
            const errorDescription = url.searchParams.get("error_description");
            const code = url.searchParams.get("code");

            if (!state || !safeEqual(state, expectedState)) {
              sendHtml(
                response,
                400,
                UI.oauth.stateMismatchTitle,
                UI.oauth.stateMismatchMessage,
              );
              finish(new Error(UI.oauth.stateMismatchError));
              return;
            }

            if (error) {
              const message = errorDescription || error;
              sendHtml(
                response,
                400,
                UI.oauth.authorizationIncompleteTitle,
                UI.oauth.providerReturned(message),
              );
              finish(new Error(message));
              return;
            }

            if (!code) {
              sendHtml(
                response,
                400,
                UI.oauth.authorizationFailedTitle,
                UI.oauth.missingCodeMessage,
              );
              finish(new Error(UI.oauth.missingCodeError));
              return;
            }

            sendHtml(
              response,
              200,
              UI.oauth.authorizationSuccessTitle,
              UI.oauth.authorizationSuccessMessage,
            );
            finish(undefined, code);
          } catch (error) {
            sendHtml(
              response,
              500,
              UI.oauth.authorizationFailedTitle,
              UI.oauth.callbackFailedMessage,
            );
            finish(
              error instanceof Error
                ? error
                : new Error(UI.oauth.callbackFailedError),
            );
          }
        };

        cancelWait = () => {
          clearTimeout(timer);
          server.removeListener("request", onRequest);
          settled = true;
          cancelWait = undefined;
          reject(new Error(UI.oauth.cancelledError));
        };

        server.on("request", onRequest);
        const timer = setTimeout(() => {
          finish(new Error(UI.oauth.timeoutError));
        }, LOGIN_TIMEOUT_MS);
      });
    },
    close() {
      cancelWait?.();
      server.close();
      server.closeAllConnections?.();
    },
  };
}
