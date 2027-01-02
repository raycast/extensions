import { execFile } from "node:child_process";
import { AmazonError, JXA, RENDER_CODE, explainScriptError, requestCode } from "./safari-script";
import { storeHost, storeUrl, type Store } from "./stores";

export { AmazonError };

// All requests run in an Amazon tab in Safari and use the existing login there.
// The extension reads neither passwords nor cookies.

interface PageResponse {
  status: number;
  url: string;
  body: string;
}

interface Job {
  mode: "request" | "render";
  host: string;
  home: string;
  url: string;
  code: string;
}

function runJxa(job: Job): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", JXA, JSON.stringify(job)],
      { maxBuffer: 200 * 1024 * 1024, timeout: 90_000 },
      (error, stdout, stderr) => {
        if (error) reject(explainScriptError(stderr || error.message));
        else resolve(stdout);
      },
    );
  });
}

// One at a time, so that parallel requests do not open several tabs.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

/** Some links come from Amazon pages. Only the selected store itself is ever requested. */
function resolveUrl(store: Store, path: string): string {
  const url = new URL(path, storeUrl(store, "/"));
  if (url.protocol !== "https:" || url.host !== storeHost(store)) {
    throw new AmazonError("other", `Unexpected target outside the store: ${url.host}`);
  }
  return url.toString();
}

async function execute(store: Store, url: string, mode: Job["mode"], code: string): Promise<PageResponse> {
  const output = await enqueue(() => runJxa({ mode, host: storeHost(store), home: storeUrl(store, "/"), url, code }));
  let response: Partial<PageResponse> & { error?: string };
  try {
    response = JSON.parse(output);
  } catch {
    throw new AmazonError("other", "Safari did not return a readable response.", url);
  }
  if (response.error !== undefined || response.status === undefined) {
    throw new AmazonError("other", `Request in Safari failed: ${response.error ?? "no response"}`, url);
  }
  return { status: response.status, url: response.url ?? url, body: response.body ?? "" };
}

function check(response: PageResponse, url: string, binary: boolean): void {
  if (/^https:\/\/[^/]+\/ap\//.test(response.url)) {
    throw new AmazonError("login", "Please sign in to Amazon in Safari.", url);
  }
  const challenge = !binary && /\/errors\/validateCaptcha|awswaf|opfcaptcha|bm-verify/i.test(response.body);
  if ([202, 406, 429, 503].includes(response.status) || (challenge && response.body.length < 50_000)) {
    throw new AmazonError("blocked", "Amazon requires a security check. Please complete it in Safari.", url);
  }
  if (response.status >= 400) {
    throw new AmazonError("other", `Amazon responded with error ${response.status}.`, url);
  }
}

export async function getPage(store: Store, path: string): Promise<string> {
  const url = resolveUrl(store, path);
  const response = await execute(store, url, "request", requestCode({ method: "GET", url, binary: false }));
  check(response, url, false);
  return response.body;
}

export async function postForm(store: Store, path: string, fields: [string, string][]): Promise<string> {
  const url = resolveUrl(store, path);
  const body = new URLSearchParams(fields).toString();
  const response = await execute(store, url, "request", requestCode({ method: "POST", url, body, binary: false }));
  check(response, url, false);
  return response.body;
}

export async function getBinary(store: Store, path: string): Promise<Buffer> {
  const url = resolveUrl(store, path);
  const response = await execute(store, url, "request", requestCode({ method: "GET", url, binary: true }));
  check(response, url, true);
  return Buffer.from(response.body, "base64");
}

/** Loads the page in its own background tab and reads the rendered content */
export async function renderPage(store: Store, path: string): Promise<string> {
  const url = resolveUrl(store, path);
  const response = await execute(store, url, "render", RENDER_CODE);
  check(response, url, false);
  return response.body;
}

/** URL of the front Safari tab. Never launches Safari and reports no errors, as it is only a shortcut. */
export function currentSafariUrl(): Promise<string | undefined> {
  const script = `const s = Application("Safari"); s.running() && s.windows.length > 0 ? s.windows[0].currentTab().url() : ""`;
  return new Promise((resolve) => {
    execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], { timeout: 3000 }, (error, stdout) =>
      resolve(error ? undefined : stdout.trim() || undefined),
    );
  });
}
