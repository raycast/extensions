export type Session =
  { method: "cookie"; cookie: string } | { method: "open"; access: string; refresh: string; expires?: number };
export type Entry = { id: string; name: string; folder: boolean; size?: number; pickcode?: string };
export type Page = { items: Entry[]; next?: number; trail?: { id: string; path: string }[] };
type Provider = Session["method"];
type Json = Record<string, unknown>;
const asObject = (v: unknown): Json => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const id = (v: unknown) =>
  typeof v === "number" && !Number.isSafeInteger(v) ? "" : /^\d+$/.test(String(v)) ? String(v) : "";
const positive = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export class DriveError extends Error {
  readonly auth: boolean;
  readonly retryable: boolean;
  constructor(message: string, auth = false, retryable = false) {
    super(message);
    this.auth = auth;
    this.retryable = retryable;
  }
}
const failure = (json: Json) => {
  const code = String(json.errno ?? json.code ?? json.errNo ?? "");
  const msg = String(json.message ?? json.error ?? json.msg ?? "");
  const auth =
    ["99", "401", "40140116", "40140117", "40140125"].includes(code) ||
    /登录|未授权|no auth|token.+(invalid|expired)/i.test(msg);
  return new DriveError(
    auth
      ? "115 rejected your credentials. Sign in again."
      : "115 could not complete the request" +
          (/^\d+$/.test(code) && code !== "0" ? " (error code " + code + ")" : "."),
    auth,
  );
};

export function parseItems(payload: unknown, method: Provider, offset: number, limit: number): Page {
  const body = asObject(payload);
  if (body.state === false || body.state === 0 || body.state === "0") throw failure(body);
  if (!Array.isArray(body.data)) throw new DriveError("115 returned an invalid folder listing.");
  const raw = body.data;
  const items = raw.flatMap((value): Entry[] => {
    const row = asObject(value);
    const folder = method === "open" ? String(row.fc) === "0" : !id(row.fid);
    const key = method === "open" ? id(row.fid) : id(folder ? row.cid : row.fid);
    const name = method === "open" ? row.fn : row.n;
    if (!key || typeof name !== "string" || !name) return [];
    const pc = row.pc ?? row.pick_code ?? row.pickcode;
    return [
      {
        id: key,
        name,
        folder,
        size: folder ? undefined : positive(method === "open" ? row.fs : row.s),
        ...(!folder && validPickcode(pc) ? { pickcode: pc } : {}),
      },
    ];
  });
  if (raw.length && !items.length) throw new DriveError("115 returned invalid file entries.");
  const count = positive(body.count);
  const next = offset + raw.length;
  return { items, next: raw.length && (count === undefined ? raw.length >= limit : next < count) ? next : undefined };
}

const hosts = new Set(["115.com", "webapi.115.com", "proapi.115.com", "passportapi.115.com", "qrcodeapi.115.com"]);
async function response(url: URL, init?: RequestInit, timeoutMs = 12000) {
  if (url.protocol !== "https:" || !hosts.has(url.hostname) || url.port || url.username || url.password) {
    throw new DriveError("This request is restricted to approved 115 endpoints.");
  }
  let res: Response;
  try {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
    res = await fetch(url, { ...init, redirect: "error", signal });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError")
      throw new DriveError("115 took too long to respond.", false, true);
    throw new DriveError("Could not connect to 115. Check your connection and try again.", false, true);
  }
  if (!res.ok)
    throw new DriveError(
      "115 request failed (HTTP " + res.status + ").",
      res.status === 401,
      res.status === 429 || res.status >= 500,
    );
  return res;
}

async function json(url: URL, init?: RequestInit, timeoutMs?: number) {
  const res = await response(url, init, timeoutMs);
  try {
    return asObject(await res.json());
  } catch {
    throw new DriveError("115 returned an unexpected response.");
  }
}
function check(body: Json) {
  if (
    body.state === false ||
    body.state === 0 ||
    body.state === "0" ||
    (body.code !== undefined && Number(body.code) !== 0 && body.state !== true && body.state !== 1)
  )
    throw failure(body);
  return asObject(body.data);
}

export function cleanCookie(input: string) {
  const pairs = input
    .trim()
    .split(";")
    .map((v) => v.trim())
    .filter(Boolean);
  const seen = new Map<string, string>();
  for (const pair of pairs) {
    const m = /^(UID|CID|SEID|KID)=([A-Za-z0-9_%+./=:-]{1,2048})$/.exec(pair);
    if (!m || seen.has(m[1])) throw new DriveError("Enter UID, CID, SEID, and optionally KID only.");
    seen.set(m[1], m[2]);
  }
  if (["UID", "CID", "SEID"].some((key) => !seen.has(key)))
    throw new DriveError("The cookie must include UID, CID, and SEID.");
  return Array.from(seen, ([k, v]) => k + "=" + v).join("; ");
}
export function webAccount(session: Extract<Session, { method: "cookie" }>) {
  const uid = /(?:^|; )UID=(\d+)(?:_|%5[Ff]|;|$)/.exec(cleanCookie(session.cookie))?.[1];
  if (!uid) throw new DriveError("Could not identify your 115 account. Scan the QR code again.");
  return uid;
}

export function cleanToken(input: string) {
  const token = input.trim();
  if (!/^[\x21-\x7e]{1,4096}$/.test(token)) throw new DriveError("Enter a valid token issued for this extension.");
  return token;
}
export async function listLive(s: Session, folder: string, offset: number, limit = 50): Promise<Page> {
  if (!id(folder) || !Number.isSafeInteger(offset) || offset < 0) throw new DriveError("Invalid folder or page.");
  const url = new URL(s.method === "open" ? "https://proapi.115.com/open/ufile/files" : "https://webapi.115.com/files");
  url.search = new URLSearchParams({
    cid: folder,
    offset: String(offset),
    limit: String(limit),
    show_dir: "1",
    cur: "1",
    o: "file_name",
    asc: "1",
  }).toString();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (s.method === "open") headers.Authorization = "Bearer " + cleanToken(s.access);
  else {
    headers.Cookie = cleanCookie(s.cookie);
    headers.Referer = "https://115.com/";
  }
  const body = await json(url, { headers });
  const page = parseItems(body, s.method, offset, limit);
  if (s.method === "cookie") {
    const current = Array.isArray(body.path) ? asObject(body.path.at(-1)).cid : undefined;
    const actual = id(current ?? body.cid);
    if (actual && actual !== folder) throw new DriveError("115 returned a different folder. Choose the folder again.");
    if (Array.isArray(body.path) && actual === folder) {
      const trail = [{ id: "0", path: "My Drive" }];
      for (const entry of body.path) {
        const { cid, name } = asObject(entry);
        const key = id(cid);
        if (key === "0") continue;
        if (!key || typeof name !== "string" || !name) break;
        trail.push({ id: key, path: trail[trail.length - 1].path + " / " + name });
      }
      if (trail.at(-1)?.id === folder) return { ...page, trail };
    }
  }
  return page;
}

export async function createFolder(session: Extract<Session, { method: "cookie" }>, parent: string, input: string) {
  const name = input.trim();
  if (!id(parent)) throw new DriveError("Choose a valid parent folder.");
  if (!name || name === "." || name === ".." || /[\\/\p{Cc}]/u.test(name))
    throw new DriveError("Enter one folder name without slashes or control characters.");
  const cookie = cleanCookie(session.cookie);
  const uncertain = new DriveError("Folder creation was not confirmed. Refresh the folder before trying again.");
  let result: Json;
  try {
    result = await json(new URL("https://webapi.115.com/files/add"), {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://115.com", Referer: "https://115.com/" },
      body: new URLSearchParams({ pid: parent, cname: name }),
    });
  } catch (err) {
    if (err instanceof DriveError && err.auth) throw err;
    throw uncertain;
  }
  const data = check(result);
  const folderID = id(result.cid ?? data.cid);
  const pid = result.pid ?? data.pid;
  if (
    !(result.state === true || result.state === 1 || result.state === "1") ||
    !folderID ||
    folderID === "0" ||
    folderID === parent ||
    (pid !== undefined && id(pid) !== parent)
  )
    throw uncertain;
  const actual = result.cname ?? data.cname;
  return { id: folderID, name: typeof actual === "string" && actual.trim() ? actual : name };
}

export async function renewSession(s: Extract<Session, { method: "open" }>): Promise<Session> {
  const body = await json(new URL("https://passportapi.115.com/open/refreshToken"), {
    method: "POST",
    body: new URLSearchParams({ refresh_token: cleanToken(s.refresh) }),
  });
  const data = check(body);
  if (typeof data.access_token !== "string" || typeof data.refresh_token !== "string")
    throw new DriveError("115 did not return both tokens. Authorize again.", true);
  const seconds = positive(data.expires_in);
  return {
    method: "open",
    access: cleanToken(data.access_token),
    refresh: cleanToken(data.refresh_token),
    expires: seconds ? Date.now() + seconds * 1000 : undefined,
  };
}

export type QR = { uid: string; time: string; sign: string };
export async function createQR(): Promise<QR> {
  const data = check(await json(new URL("https://qrcodeapi.115.com/api/1.0/web/1.0/token/")));
  const { uid, time, sign } = data;
  if (
    typeof uid !== "string" ||
    !/^[A-Za-z0-9_-]{8,128}$/.test(uid) ||
    !/^\d{8,16}$/.test(String(time)) ||
    typeof sign !== "string" ||
    !sign
  )
    throw new DriveError("115 did not return a valid QR code.");
  return { uid, time: String(time), sign };
}
export async function qrImage(qr: QR) {
  const url = new URL("https://qrcodeapi.115.com/api/1.0/web/1.0/qrcode");
  url.searchParams.set("uid", qr.uid);
  const res = await response(url);
  if (!res.headers.get("content-type")?.startsWith("image/"))
    throw new DriveError("115 did not return a QR code image.");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 256_000 || !bytes.length) throw new DriveError("Invalid QR code image size.");
  return bytes;
}
export async function qrStatus(qr: QR, signal?: AbortSignal) {
  const url = new URL("https://qrcodeapi.115.com/get/status/");
  url.search = new URLSearchParams(qr).toString();
  const body = await json(url, { signal }, 65000);
  const data = check(body);
  // An idle long poll may end successfully without a status payload. It is not an approval.
  if ((body.state === true || body.state === 1 || body.state === "1") && data.status === undefined) return 0;
  const status = Number(data.status);
  if (![0, 1, 2, -1, -2].includes(status)) throw new DriveError("Unknown QR code status.");
  return status;
}
export async function exchangeQR(qr: QR): Promise<Session> {
  const body = await json(new URL("https://passportapi.115.com/app/1.0/web/1.0/login/qrcode/"), {
    method: "POST",
    body: new URLSearchParams({ account: qr.uid }),
  });
  const cookie = asObject(check(body).cookie);
  const fields = ["UID", "CID", "SEID", "KID"].flatMap((key) =>
    typeof cookie[key] === "string" ? [key + "=" + cookie[key]] : [],
  );
  return { method: "cookie", cookie: cleanCookie(fields.join("; ")) };
}

export type CloudTask = { name: string; hash: string; status?: number; percent?: number; fileID?: string };
type OfflineContext = { headers: Record<string, string>; uid: string; sign: string; time: string; folderID: string };

export function getMagnet(input: string) {
  const magnet = input.trim();
  if (magnet.length > 4096 || /[\r\n]/.test(magnet)) throw new DriveError("Enter one magnet link at a time.");
  let url: URL;
  try {
    url = new URL(magnet);
  } catch {
    throw new DriveError("Enter a valid magnet link.");
  }
  const hashes = url.searchParams
    .getAll("xt")
    .map((xt) => /^urn:btih:([a-f0-9]{40}|[A-Z2-7]{32})$/i.exec(xt)?.[1])
    .filter((x): x is string => !!x);
  if (!magnet.startsWith("magnet:?") || url.hash || hashes.length !== 1)
    throw new DriveError("The magnet link needs a valid BTIH hash.");
  const h = hashes[0];
  if (h.length === 40) return { magnet, hash: h.toLowerCase() };
  let bits = 0,
    buffer = 0;
  const bytes = [];
  for (const ch of h.toUpperCase()) {
    buffer = (buffer << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 255);
    }
  }
  return { magnet, hash: Buffer.from(bytes).toString("hex") };
}

export function clipboardMagnet(text?: string) {
  const input = text?.trim();
  if (!input || /\s/.test(input) || input.indexOf("magnet:?", 1) !== -1) return "";
  try {
    return getMagnet(input).magnet;
  } catch {
    return "";
  }
}

function browserTask(op: string, ctx: OfflineContext, args: Record<string, string>) {
  const url = new URL("https://115.com/web/lixian/");
  url.search = new URLSearchParams({ ct: "lixian", ac: op }).toString();
  return json(url, {
    method: "POST",
    headers: ctx.headers,
    body: new URLSearchParams({ ...args, uid: ctx.uid, sign: ctx.sign, time: ctx.time }),
  });
}

async function offlineContext(session: Session): Promise<OfflineContext> {
  if (session.method !== "cookie") throw new DriveError("Cloud downloads require a 115 web session.");
  const headers = {
    Cookie: cleanCookie(session.cookie),
    Referer: "https://115.com/",
    Origin: "https://115.com",
    Accept: "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest",
  };
  const signature = await json(new URL("https://115.com/?ct=offline&ac=space"), { headers });
  const signatureData = check(signature);
  const sign = signature.sign ?? signatureData.sign,
    time = signature.time ?? signatureData.time;
  if (typeof sign !== "string" || !sign || !/^\d+$/.test(String(time)))
    throw new DriveError("Could not confirm cloud download access. No task was submitted.");
  const dest = await json(new URL("https://webapi.115.com/offine/downpath"), { headers });
  const destObject = check(dest);
  const destData = Array.isArray(dest.data) ? asObject(dest.data[0]) : destObject;
  const folderID = id(dest.file_id ?? destData.file_id);
  const uid = id(dest.user_id ?? destData.user_id);
  if (!folderID || !uid) throw new DriveError("Could not verify the default download folder. No task was submitted.");
  return { headers, uid, sign, time: String(time), folderID };
}

export function parseCloudTasks(response: Json, page: number) {
  const data = check(response);
  const tasks = response.tasks ?? data.tasks;
  if (!Array.isArray(tasks)) throw new DriveError("115 did not return a valid download list.");
  const items = tasks.map((value): CloudTask => {
    const task = asObject(value);
    const hash = typeof task.info_hash === "string" ? task.info_hash.toLowerCase() : "";
    const name = typeof task.name === "string" ? task.name.trim() : "";
    if (!hash && !name) throw new DriveError("115 returned an invalid download task.");
    const percent = Number(task.percentDone ?? task.percent_done ?? NaN);
    const status = Number(task.status ?? NaN);
    return {
      name: name || hash,
      hash,
      status: Number.isInteger(status) ? status : undefined,
      percent: percent >= 0 && percent <= 100 ? percent : undefined,
      fileID: id(task.file_id) || undefined,
    };
  });
  const pages = Number(response.page_count ?? data.page_count);
  return { items, hasNext: items.length > 0 && Number.isSafeInteger(pages) && page < pages };
}

export function taskStatus(task: CloudTask) {
  const progress = task.percent === undefined ? "" : " · " + task.percent + "%";
  switch (task.status) {
    case -1:
      return "Failed";
    case 0:
      return "Queued" + progress;
    case 1:
      return "Downloading" + progress;
    case 2:
      return "Completed";
    default:
      return "Unknown status" + progress;
  }
}

async function taskPage(ctx: OfflineContext, page: number) {
  return parseCloudTasks(await browserTask("task_lists", ctx, { page: String(page) }), page);
}

export async function listCloudTasks(session: Session, page = 1) {
  return taskPage(await offlineContext(session), page);
}

async function findTask(ctx: OfflineContext, hash: string) {
  return (await taskPage(ctx, 1)).items.find((task) => task.hash === hash);
}

export type CloudResult = { receipt: "existing" | "accepted" | "unknown"; task?: CloudTask };

export async function submitCloudTask(session: Session, input: string, folderID?: string): Promise<CloudResult> {
  const { magnet, hash } = getMagnet(input);
  const ctx = await offlineContext(session);
  if (folderID !== undefined) {
    if (session.method !== "cookie" || webAccount(session) !== ctx.uid)
      throw new DriveError("Your 115 account changed. Reopen Add Cloud Download.");
    try {
      await listLive(session, folderID, 0, 1);
    } catch (err) {
      if (err instanceof DriveError && (err.auth || err.retryable)) throw err;
      throw new DriveError("Could not verify the destination. Choose another folder. No task was submitted.");
    }
  }
  const existing = await findTask(ctx, hash);
  if (existing) return { receipt: "existing", task: existing };
  let result: Json;
  try {
    result = await browserTask("add_task_url", ctx, {
      url: magnet,
      wp_path_id: folderID ?? ctx.folderID,
      savepath: "",
    });
  } catch {
    // Submission is not idempotent at our layer. Never retry an uncertain POST automatically.
    const task = await findTask(ctx, hash).catch(() => undefined);
    return task ? { receipt: "existing", task } : { receipt: "unknown" };
  }
  check(result);
  if (!(result.state === true || result.state === 1 || result.state === "1")) return { receipt: "unknown" };
  const task = await findTask(ctx, hash).catch(() => undefined);
  return { receipt: "accepted", task };
}

function validPickcode(v: unknown): v is string {
  return typeof v === "string" && /^[a-z0-9]{8,64}$/i.test(v);
}

export function webFolder(folder: string) {
  const url = new URL("https://115.com/");
  url.search = new URLSearchParams({ mode: "wangpan", cid: id(folder) || "0" }).toString();
  return url.href;
}

export function videoPlayer(entry: Entry) {
  if (!validPickcode(entry.pickcode)) return undefined;
  const url = new URL("https://115.com/");
  url.search = new URLSearchParams({ ct: "play", ac: "location", pickcode: entry.pickcode, hls: "1" }).toString();
  return url.href;
}

const previewExt = {
  text: ["txt", "md", "markdown", "csv", "tsv", "log", "json", "xml", "yaml", "yml", "ini", "srt", "vtt"],
  image: ["png", "jpg", "jpeg", "gif", "webp"],
  document: ["pdf", "docx", "xlsx", "pptx", "rtf", "heic", "heif", "tif", "tiff", "bmp"],
  audio: ["mp3", "m4a", "aac", "wav", "aiff", "aif", "flac", "ogg", "opus"],
  video: ["mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "m2ts", "ts", "flv", "rmvb", "mpg", "mpeg", "3gp"],
} as const;
export type PreviewKind = keyof typeof previewExt;
const previewLimit = {
  text: 192 * 1024,
  image: 8 * 1024 ** 2,
  document: 24 * 1024 ** 2,
  audio: 24 * 1024 ** 2,
  video: 0,
};

export function previewInfo(entry: Entry) {
  if (entry.folder) return undefined;
  const ext = /\.([a-z0-9]+)$/i.exec(entry.name)?.[1].toLowerCase();
  const kind = (Object.keys(previewExt) as PreviewKind[]).find((k) =>
    (previewExt[k] as readonly string[]).includes(ext ?? ""),
  );
  return ext && kind ? { kind, ext, limit: previewLimit[kind] } : undefined;
}

export function transferURL(value: unknown, base?: URL) {
  if (typeof value !== "string" || !value) throw new DriveError("115 did not provide a preview URL.");
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new DriveError("115 returned an invalid preview URL.");
  }
  const known = ["115.com", "115cdn.net", "115cdn.com"].some(
    (domain) => url.hostname === domain || url.hostname.endsWith("." + domain),
  );
  if (!known || url.protocol !== "https:" || url.username || url.password || url.port)
    throw new DriveError("The preview URL is outside the trusted 115 HTTPS domains.");
  return url;
}

const previewUA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
async function previewURL(session: Session, entry: Entry, signal: AbortSignal) {
  if (!validPickcode(entry.pickcode)) throw new DriveError("This file has no preview ID.");
  const headers = { "User-Agent": previewUA, Accept: "application/json" };
  if (session.method === "cookie") {
    const url = new URL("https://webapi.115.com/files/download");
    url.search = new URLSearchParams({ pickcode: entry.pickcode, local: "1" }).toString();
    const body = await json(url, {
      signal,
      headers: { ...headers, Cookie: cleanCookie(session.cookie), Referer: "https://115.com/" },
    });
    const data = check(body);
    return transferURL(body.file_url ?? data.file_url);
  }
  const body = await json(new URL("https://proapi.115.com/open/ufile/downurl"), {
    method: "POST",
    signal,
    headers: { ...headers, Authorization: "Bearer " + cleanToken(session.access) },
    body: new URLSearchParams({ pick_code: entry.pickcode }),
  });
  const data = check(body);
  const file = asObject(data[entry.id] ?? Object.values(data).find((v) => asObject(v).pick_code === entry.pickcode));
  return transferURL(asObject(file.url).url);
}

export async function readPreview(session: Session, entry: Entry, signal: AbortSignal) {
  const info = previewInfo(entry);
  if (!info || !info.limit) throw new DriveError("Open this file on the 115 website.");
  if (entry.size !== undefined && entry.size > info.limit)
    throw new DriveError("This file exceeds the local preview limit. Open it on the 115 website.");
  const stop = AbortSignal.any([signal, AbortSignal.timeout(25_000)]);
  let target = await previewURL(session, entry, stop);
  let res: Response | undefined;
  for (let redirects = 0; redirects <= 2; redirects++) {
    try {
      // A signed link is all the CDN gets. Never forward the login Cookie or Bearer token.
      res = await fetch(target, { redirect: "manual", signal: stop, headers: { "User-Agent": previewUA } });
    } catch {
      throw new DriveError("Could not load the preview. Try again later.");
    }
    if (![301, 302, 303, 307, 308].includes(res.status)) break;
    void res.body?.cancel().catch(() => {});
    target = transferURL(res.headers.get("location"), target);
  }
  if (!res?.ok || !res.body)
    throw new DriveError("Preview unavailable (HTTP " + (res?.status ?? "?") + "). Open the file on the 115 website.");
  const type = res.headers.get("content-type")?.split(";")[0].toLowerCase();
  if (type === "text/html" || (type === "application/json" && info.kind !== "text")) {
    void res.body.cancel().catch(() => {});
    throw new DriveError("115 returned a web page or error instead of a file.");
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    if (Number(res.headers.get("content-length")) > info.limit)
      throw new DriveError("This file exceeds the local preview limit. Open it on the 115 website.");
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((bytes += value.byteLength) > info.limit)
        throw new DriveError("This file exceeds the local preview limit. Open it on the 115 website.");
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const buffer = Buffer.concat(chunks, bytes);
  if (!bytes && info.kind !== "text") throw new DriveError("115 returned an empty preview.");
  return { ...info, buffer };
}

export function imageExtension(bytes: Buffer) {
  const type = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      ? "jpeg"
      : /^(GIF87a|GIF89a)$/.test(bytes.subarray(0, 6).toString("ascii"))
        ? "gif"
        : bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP"
          ? "webp"
          : undefined;
  if (!type) throw new DriveError("Unrecognized image format.");
  return type === "jpeg" ? "jpg" : type;
}

export function inlineText(bytes: Buffer) {
  let value: string;
  try {
    const encoding =
      bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" : bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
    try {
      value = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      if (encoding !== "utf-8") throw new Error();
      value = new TextDecoder("gb18030", { fatal: true }).decode(bytes);
    }
  } catch {
    throw new DriveError("Unsupported text encoding.");
  }
  if (value.includes("\0")) throw new DriveError("This file cannot be previewed as text.");
  if (!value.trim()) return "This file has no text to display.";
  const longest = (value.match(/`+/g) ?? []).reduce((length, run) => Math.max(length, run.length), 0);
  const fence = "`".repeat(Math.max(3, longest + 1));
  return fence + "\n" + value + "\n" + fence;
}
