import { AesSession, md5Hex, rsaEncrypt } from "./crypto";
import { post } from "./http";

/**
 * Archer routers with the classic LuCI web interface come in two login flavours:
 * - "classic": RSA-signed and AES-encrypted requests (Archer A6, A7, C6, C7, AX10, AX20, AX50 …)
 * - "plain": newer firmware (1.11+) with an RSA-encrypted password and plain JSON requests
 * The flavour is told apart by the size of the password key, as the web interface does.
 */
export type LoginFlavour = "classic" | "plain";

export type Params = Record<string, string | number | boolean | (string | number)[]>;

export class RouterError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    /** True when the failure looks like an expired or replaced login session. */
    readonly sessionExpired = false,
  ) {
    super(message);
    this.name = "RouterError";
  }
}

type Json = Record<string, unknown>;

const ERROR_MESSAGES: Record<string, string> = {
  "login failed": "Wrong router password.",
  "exceeded max attempts": "Too many failed logins. The router locked the login for a while; try again later.",
  "user conflict": "Another administrator is logged in to the router.",
  timeout: "The router session expired. Try again.",
  "no such callback": "This router doesn't support that setting.",
};

function describeError(code: unknown, fallback: string): string {
  if (typeof code === "string" && code) return ERROR_MESSAGES[code] ?? `The router answered “${code}”.`;
  if (typeof code === "number" && code !== 0) return `The router answered with error ${code}.`;
  return fallback;
}

function isSessionCode(code: unknown): boolean {
  return code === "timeout" || code === "user conflict" || code === "-40401" || code === -40401;
}

function parseJson(text: string): Json | unknown[] | undefined {
  try {
    return JSON.parse(text) as Json | unknown[];
  } catch {
    return undefined;
  }
}

export function normalizeHost(address: string): string {
  const trimmed = address.trim().replace(/\/+$/, "");
  if (!trimmed) return "http://192.168.0.1";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

/** Everything needed to reuse a logged-in session without logging in again. */
export interface SessionSnapshot {
  host: string;
  flavour: LoginFlavour;
  stok: string;
  sysauth: string;
  seq: number;
  signN: string;
  signE: string;
  aesKey: string;
  aesIv: string;
}

export class RouterClient {
  readonly host: string;
  private stok = "";
  private sysauth = "";
  private logged = false;
  private flavour: LoginFlavour | undefined;
  private pwdN = "";
  private pwdE = "";
  private seq = 0;
  private signN = "";
  private signE = "";
  private aes = new AesSession();
  /** Table metadata (e.g. max_rules) that some forms return next to their data. */
  lastOthers: Json | undefined;

  constructor(
    host: string,
    private readonly username: string,
    private readonly password: string,
    private readonly timeoutMs = 15000,
  ) {
    this.host = normalizeHost(host);
  }

  get loginFlavour() {
    return this.flavour;
  }

  snapshot(): SessionSnapshot | undefined {
    if (!this.logged || !this.flavour) return undefined;
    return {
      host: this.host,
      flavour: this.flavour,
      stok: this.stok,
      sysauth: this.sysauth,
      seq: this.seq,
      signN: this.signN,
      signE: this.signE,
      aesKey: this.aes.key,
      aesIv: this.aes.iv,
    };
  }

  restore(snapshot: SessionSnapshot): void {
    this.flavour = snapshot.flavour;
    this.stok = snapshot.stok;
    this.sysauth = snapshot.sysauth;
    this.seq = snapshot.seq;
    this.signN = snapshot.signN;
    this.signE = snapshot.signE;
    this.aes = new AesSession(snapshot.aesKey, snapshot.aesIv);
    this.logged = true;
  }

  private get referer() {
    return `${this.host}/webpages/index.html`;
  }

  private loginHeaders() {
    return { Referer: this.referer, "Content-Type": "application/x-www-form-urlencoded" };
  }

  private async readKeys() {
    const response = await post(
      `${this.host}/cgi-bin/luci/;stok=/login?form=keys&operation=read`,
      "",
      {},
      this.timeoutMs,
    );
    const json = parseJson(response.text) as Json | undefined;
    const keys = (json?.data as Json | undefined)?.password;
    if (!Array.isArray(keys) || typeof keys[0] !== "string" || typeof keys[1] !== "string") {
      throw new RouterError(
        "This router doesn't use the Archer login this extension supports, or the address isn't a TP-Link router.",
      );
    }
    this.pwdN = keys[0];
    this.pwdE = keys[1];
    this.flavour = this.pwdN.length >= 512 ? "plain" : "classic";
  }

  private async readSeq() {
    const response = await post(
      `${this.host}/cgi-bin/luci/;stok=/login?form=auth&operation=read`,
      "",
      {},
      this.timeoutMs,
    );
    const data = (parseJson(response.text) as Json | undefined)?.data as Json | undefined;
    const key = data?.key;
    if (!data || !Array.isArray(key)) throw new RouterError("The router didn't send its login key.");
    this.seq = Number(data.seq);
    this.signN = String(key[0]);
    this.signE = String(key[1]);
  }

  private encryptedBody(text: string): string {
    const data = this.aes.encrypt(text);
    const hash = md5Hex(this.username + this.password);
    const sign = this.aes.signature(this.seq + data.length, !this.logged, hash, this.signN, this.signE);
    return new URLSearchParams({ sign, data }).toString();
  }

  /**
   * Logs in. With `takeOver` off, the router refuses ("user conflict") while someone is signed in to the web
   * interface, instead of signing them out — the router allows only one admin session.
   */
  async login({ takeOver = true }: { takeOver?: boolean } = {}): Promise<void> {
    if (this.password.length > 125) throw new RouterError("The router password is too long.");
    await this.readKeys();
    const encryptedPassword = rsaEncrypt(this.password, this.pwdN, this.pwdE);
    const url = `${this.host}/cgi-bin/luci/;stok=/login?form=login`;

    let json: Json | undefined;
    let cookies: string[] = [];
    if (this.flavour === "plain") {
      const response = await post(
        url,
        `operation=login&password=${encryptedPassword}`,
        this.loginHeaders(),
        this.timeoutMs,
      );
      json = parseJson(response.text) as Json | undefined;
      cookies = response.setCookie;
    } else {
      for (let attempt = 0; attempt < 2; attempt++) {
        await this.readSeq();
        this.aes = new AesSession();
        const response = await post(
          url,
          this.encryptedBody(`operation=login&password=${encryptedPassword}${takeOver ? "&confirm=true" : ""}`),
          this.loginHeaders(),
          this.timeoutMs,
        );
        const outer = parseJson(response.text) as Json | undefined;
        if (response.status !== 403 && outer) {
          json = typeof outer.data === "string" ? (parseJson(this.aes.decrypt(outer.data)) as Json) : outer;
          cookies = response.setCookie;
          break;
        }
        if (attempt === 1) throw new RouterError("The router refused the login request.");
      }
    }

    const data = json?.data as Json | undefined;
    if (!json || !data || typeof data.stok !== "string") {
      const code = data?.errorcode ?? json?.errorcode;
      let message = describeError(
        code,
        "The router didn't accept the login. Check the password in the extension preferences.",
      );
      const allowed = Number(data?.attemptsAllowed);
      if (code === "login failed" && Number.isFinite(allowed)) {
        message += ` ${allowed} ${allowed === 1 ? "attempt" : "attempts"} left before the router locks the login.`;
      }
      throw new RouterError(message, typeof code === "string" ? code : undefined);
    }

    this.stok = data.stok;
    for (const cookie of cookies) {
      const match = /sysauth=([^;]+)/.exec(cookie);
      if (match) this.sysauth = match[1];
    }
    this.logged = true;
  }

  /**
   * Sends one form request. Parameters go into the JSON body and, unless the path already has them,
   * into the query string too — the firmware reads some of them from the URL.
   */
  async request<T = unknown>(
    path: string,
    params: Params,
    options: { ignoreResponse?: boolean; ignoreErrors?: boolean } = {},
  ): Promise<T> {
    if (!this.logged) throw new RouterError("Not logged in to the router.");

    let fullPath = path;
    const body: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(params)) {
      // Lists (e.g. the keys of rows to delete) stay JSON arrays; they don't go into the URL.
      if (Array.isArray(raw)) {
        body[key] = raw;
        continue;
      }
      const value = String(raw);
      body[key] = value;
      // Like the web interface, only the operation goes into the URL; everything else stays in the
      // (encrypted) body, so passwords never travel in plain text.
      if (key === "operation" && !fullPath.includes("operation="))
        fullPath += `${fullPath.includes("?") ? "&" : "?"}operation=${encodeURIComponent(value)}`;
    }
    const json = JSON.stringify(body);
    const payload = this.flavour === "classic" ? this.encryptedBody(json) : json;
    const headers: Record<string, string> = {
      Referer: this.referer,
      Origin: this.host,
      "Content-Type": "application/json",
    };
    if (this.sysauth) headers.Cookie = `sysauth=${this.sysauth}`;

    const url = `${this.host}/cgi-bin/luci/;stok=${this.stok}/${fullPath}`;
    const expired = (message: string) => new RouterError(message, "session", true);
    if (options.ignoreResponse) {
      // Reboot, reset and logout may drop the connection after the router took the request; only that is
      // tolerated. A router that can't be reached never got it, so that still fails.
      let response;
      try {
        response = await post(url, payload, headers, this.timeoutMs);
      } catch (error) {
        // Only a connection the router closed after taking the request means it's restarting.
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ECONNRESET" || code === "EPIPE" || code === "ECONNABORTED") return undefined as T;
        throw error;
      }
      if (response.status === 401 || response.status === 403) throw expired("The router session expired.");
      if (response.status >= 400) throw new RouterError(`The router refused that (HTTP ${response.status}).`);
      const outer = parseJson(response.text);
      if (outer && !Array.isArray(outer)) {
        if (isSessionCode(outer.errorcode))
          throw expired(describeError(outer.errorcode, "The router session expired."));
        let inner: Json = outer;
        if (this.flavour === "classic" && typeof outer.data === "string" && outer.data) {
          const decrypted = parseJson(this.aes.decrypt(outer.data));
          if (decrypted && !Array.isArray(decrypted)) inner = decrypted;
        }
        if (inner.success === false) throw new RouterError(describeError(inner.errorcode, "The router refused that."));
      }
      return undefined as T;
    }

    const response = await post(url, payload, headers, this.timeoutMs);
    if (response.status === 401 || response.status === 403) throw expired("The router session expired.");
    if (response.status === 404) throw new RouterError(ERROR_MESSAGES["no such callback"], "no such callback");
    const outer = parseJson(response.text);
    if (!outer || Array.isArray(outer)) {
      throw expired(`The router gave an unexpected answer to ${path.split("?")[0]} (HTTP ${response.status}).`);
    }

    if (!("data" in outer)) {
      if (isSessionCode(outer.errorcode)) throw expired(describeError(outer.errorcode, "The router session expired."));
      if (options.ignoreErrors) return outer as T;
      throw new RouterError(describeError(outer.errorcode, `The router didn't answer ${path} with data.`));
    }

    let inner: Json = outer;
    if (this.flavour === "classic") {
      // An empty answer means the router dropped this session, e.g. after a login from the browser.
      if (!outer.data) throw expired(`The router sent an empty answer to ${path}.`);
      const decrypted = parseJson(this.aes.decrypt(String(outer.data)));
      if (!decrypted || Array.isArray(decrypted))
        throw new RouterError(`The router's answer to ${path} couldn't be read.`);
      inner = decrypted;
    }

    if (inner.success && "data" in inner) {
      const others = inner.others;
      this.lastOthers = others && typeof others === "object" && !Array.isArray(others) ? (others as Json) : undefined;
      return inner.data as T;
    }
    const innerData = inner.data as Json | undefined;
    const innerCode = inner.errorcode ?? innerData?.errorcode;
    if (isSessionCode(innerCode)) throw expired(describeError(innerCode, "The router session expired."));
    if (options.ignoreErrors) return inner as T;
    throw new RouterError(
      describeError(
        inner.errorcode ?? innerData?.errorcode,
        `The router rejected the request to ${path.split("?")[0]}.`,
      ),
      typeof inner.errorcode === "string" ? inner.errorcode : undefined,
    );
  }

  private baseHeaders(): Record<string, string> {
    const headers: Record<string, string> = { Referer: this.referer, Origin: this.host };
    if (this.sysauth) headers.Cookie = `sysauth=${this.sysauth}`;
    return headers;
  }

  /**
   * Posts a classic HTML form the way the web interface does for files: multipart, not encrypted, with the
   * fields as plain parts. Used for backups, logs, firmware images and certificates.
   */
  private async multipart(path: string, params: Params, file?: { field: string; name: string; data: Buffer }) {
    if (!this.logged) throw new RouterError("Not logged in to the router.");
    const url = `${this.host}/cgi-bin/luci/;stok=${this.stok}/${path}`;
    const boundary = `----RaycastTPLink${Date.now().toString(16)}`;
    const parts: Buffer[] = [];
    for (const [key, raw] of Object.entries(params)) {
      const value = Array.isArray(raw) ? raw.join(",") : String(raw);
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
    }
    if (file) {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
        ),
        file.data,
        Buffer.from("\r\n"),
      );
    }
    parts.push(Buffer.from(`--${boundary}--\r\n`));
    const response = await post(
      url,
      Buffer.concat(parts),
      { ...this.baseHeaders(), "Content-Type": `multipart/form-data; boundary=${boundary}` },
      Math.max(this.timeoutMs, file ? 180000 : 60000),
    );
    if (response.status === 401 || response.status === 403)
      throw new RouterError("The router session expired.", "session", true);
    return response;
  }

  /** Reads a file the router sends back, e.g. a settings backup. Returns the bytes and the file name. */
  async download(path: string, params: Params): Promise<{ data: Buffer; fileName?: string }> {
    const response = await this.multipart(path, params);
    const type = String(response.headers["content-type"] ?? "");
    // An error page is not a backup: only a successful, non-HTML answer counts as the file.
    if (response.status >= 400) throw new RouterError(`The router didn't send the file (HTTP ${response.status}).`);
    if (type.includes("text/html") || response.buffer.length === 0)
      throw new RouterError("The router answered with a page instead of the file.");
    const json = parseJson(response.text);
    if (json && !Array.isArray(json)) {
      const message = describeError(json.errorcode, "The router didn't send a file.");
      throw new RouterError(message, typeof json.errorcode === "string" ? json.errorcode : undefined);
    }
    const disposition = String(response.headers["content-disposition"] ?? "");
    const fileName = /filename="?([^";]+)"?/.exec(disposition)?.[1];
    return { data: response.buffer, fileName };
  }

  /** Sends a file to the router as a form upload, e.g. a firmware image or a settings backup. */
  async upload(path: string, params: Params, field: string, fileName: string, file: Buffer): Promise<unknown> {
    const response = await this.multipart(path, params, { field, name: fileName, data: file });
    const outer = parseJson(response.text) as Json | undefined;
    if (!outer) throw new RouterError(`The router gave an unexpected answer to the upload (HTTP ${response.status}).`);
    let inner: Json = outer;
    if (this.flavour === "classic" && typeof outer.data === "string" && outer.data) {
      try {
        const decrypted = parseJson(this.aes.decrypt(outer.data));
        if (decrypted && !Array.isArray(decrypted)) inner = decrypted;
      } catch {
        // Plain answer.
      }
    }
    if (inner.success === false || (inner.errorcode && inner.errorcode !== 0)) {
      throw new RouterError(describeError(inner.errorcode, "The router rejected the file."));
    }
    return inner.data;
  }

  async logout(): Promise<void> {
    if (!this.logged) return;
    await this.request("admin/system?form=logout", { operation: "write" }, { ignoreResponse: true });
    this.stok = "";
    this.sysauth = "";
    this.logged = false;
  }
}
