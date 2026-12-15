import { z } from "zod";
import { type Config, type Family, type Route, segment, UserError } from "../config.ts";

type Query = Record<string, string | number | undefined>;

const diagnosticQueryKeys = new Set([
  "api-version",
  "$top",
  "top",
  "statusFilter",
  "queryOrder",
  "maxBuildsPerDefinition",
]);
const azureError = z.object({
  message: z.string().optional().catch(undefined),
  typeKey: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_]{0,95}$/u)
    .optional()
    .catch(undefined),
});

function describeMismatch(issues: readonly z.core.$ZodIssue[], showField: boolean) {
  let issue: z.core.$ZodIssue | undefined = issues[0];
  const path: PropertyKey[] = [];
  while (issue) {
    path.push(...issue.path);
    if (issue.code !== "invalid_union") break;
    // Prefer the branch that reached a field over one that rejected the envelope.
    issue = issue.errors.flat().sort((a, b) => b.path.length - a.path.length)[0];
  }
  if (!issue) return "Validation failed.";
  const field = showField
    ? path
        .map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`))
        .join("")
        .replace(/^\./u, "")
    : "";
  const input = issue.input;
  const received =
    input === undefined ? "missing" : input === null ? "null" : Array.isArray(input) ? "array" : typeof input;
  const reason = issue.code === "invalid_type" ? `expected ${issue.expected}, received ${received}` : issue.code;
  return `${field ? `${field}: ` : ""}${reason}.`;
}

export class ApiError extends UserError {
  readonly family: Family;
  readonly status: number;
  readonly incompatible: boolean;

  constructor(family: Family, status: number, message: string, incompatible = false) {
    super(`${family}: ${message}`);
    this.family = family;
    this.status = status;
    this.incompatible = incompatible;
  }
}

export const unavailable = (error: unknown) =>
  error instanceof ApiError && ([401, 403, 404, 405, 501].includes(error.status) || error.incompatible);

export async function optionalRead<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (!unavailable(error)) throw error;
    return undefined;
  }
}

export const chunks = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

const credentialFailure = (error: unknown) => error instanceof ApiError && [401, 403].includes(error.status);

export async function joinReads<T extends unknown[]>(...reads: T) {
  // Drain sibling work before the refresh commits or rolls back.
  const failures = (await Promise.allSettled(reads)).filter((result) => result.status === "rejected");
  if (failures.length) throw (failures.find(({ reason }) => credentialFailure(reason)) ?? failures[0]).reason;
  return Promise.all(reads);
}

export async function mapBounded<T, U>(items: readonly T[], work: (item: T) => Promise<U>, width = 4): Promise<U[]> {
  const results: U[] = [];
  let next = 0;
  let failed = false;
  let failure: unknown;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (!failed && next < items.length) {
        const index = next++;
        try {
          results[index] = await work(items[index]);
        } catch (error) {
          if (!failed || credentialFailure(error)) failure = error;
          failed = true;
        }
      }
    }),
  );
  if (failed) throw failure;
  return results;
}

export class RequestPool {
  #slots = 4;
  readonly #waiting: (() => void)[] = [];

  async run<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (this.#slots) {
      this.#slots--;
    } else {
      await new Promise<void>((resolve, reject) => {
        const ready = () => {
          signal.removeEventListener("abort", abort);
          resolve();
        };
        const abort = () => {
          this.#waiting.splice(this.#waiting.indexOf(ready), 1);
          reject(signal.reason);
        };
        this.#waiting.push(ready);
        signal.addEventListener("abort", abort, { once: true });
      });
    }
    try {
      signal.throwIfAborted();
      return await work();
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#slots++;
    }
  }
}

type GetOptions = { route?: Route; project?: boolean | string; query?: Query; preview?: number; preferred?: string };

export class Azure {
  readonly config: Config;
  readonly #token: string;
  readonly #authorization: string;
  readonly #versions = new Map<string, string>();
  readonly #fetch: typeof fetch;
  readonly #signal: AbortSignal;
  readonly #requests: RequestPool;

  constructor(
    config: Config,
    pat: string,
    options: { fetch?: typeof fetch; signal?: AbortSignal; requests?: RequestPool } = {},
  ) {
    this.config = config;
    this.#token = pat;
    this.#authorization = `Basic ${Buffer.from(`:${pat}`).toString("base64")}`;
    this.#fetch = options.fetch ?? fetch;
    this.#signal = options.signal ?? AbortSignal.timeout(90_000);
    this.#requests = options.requests ?? new RequestPool();
  }

  #requestDiagnostic(path: string, url: URL) {
    const continuation = url.searchParams.get("continuationToken");
    const credentials = [this.#token, this.#authorization.slice(6), Buffer.from(this.#token).toString("base64")];
    const sensitive = [...credentials, ...(continuation ? [continuation] : [])].flatMap((value) => [
      value,
      encodeURIComponent(value.toWellFormed()),
      new URLSearchParams({ v: value }).toString().slice(2),
    ]);
    const safe = (value?: string) => {
      if (!value || sensitive.some((secret) => value.includes(secret))) return undefined;
      const text = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
      if (!text || sensitive.some((secret) => text.includes(secret))) return undefined;
      return text.length > 400 ? `${text.slice(0, 400)}...` : text;
    };
    const query = new URLSearchParams([...url.searchParams].filter(([key]) => diagnosticQueryKeys.has(key)));
    const request = safe(`/_apis/${path}?${query}`) ?? "[request details withheld]";
    return { request: `GET ${request}${continuation ? " (continuation page)" : ""}`, safe };
  }

  #describeBadRequest(path: string, url: URL, body: string) {
    const { request, safe } = this.#requestDiagnostic(path, url);
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      // Proxies may return HTML or plain text; don't display the raw response.
    }
    const parsed = azureError.safeParse(payload);
    const details = parsed.success && [safe(parsed.data.typeKey), safe(parsed.data.message)].filter(Boolean).join(": ");
    return `Azure DevOps returned HTTP 400 for ${request}. ${details || "No safe Azure error details were available."}`;
  }

  async get<T>(family: Family, path: string, schema: z.ZodType<T>, options: GetOptions = {}) {
    try {
      return await this.#requests.run(this.#signal, () => this.#get(family, path, schema, options));
    } catch (error) {
      if (this.#signal.aborted && error === this.#signal.reason) {
        throw new ApiError(family, 0, "The request timed out.");
      }
      throw error;
    }
  }

  async #get<T>(family: Family, path: string, schema: z.ZodType<T>, options: GetOptions) {
    const root =
      typeof options.project === "string"
        ? `${this.config.hosts.core}/${segment(options.project)}`
        : options.project
          ? this.config.projectRoot
          : this.config.hosts.core;
    const base = options.route ? root.replace(this.config.hosts.core, this.config.hosts[options.route]) : root;
    const url = new URL(`${base}/_apis/${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const versionKey = `${family}:${options.preview ?? ""}`;
    const suffix = options.preview ? `-preview.${options.preview}` : "";
    const versions = Array.from(
      new Set(
        [
          this.#versions.get(versionKey),
          this.config.overrides[family],
          ...(options.preferred ? [options.preferred + suffix] : []),
          ...(this.config.platform === "server" ? ["7.0", "7.1"] : ["7.1", "7.0"]).map((version) => version + suffix),
        ].filter((v): v is string => Boolean(v)),
      ),
    );
    let last: ApiError | undefined;
    for (const version of versions) {
      url.searchParams.set("api-version", version);
      const signal = AbortSignal.any([this.#signal, AbortSignal.timeout(12_000)]);
      try {
        const response = await this.#fetch(url, {
          method: "GET",
          headers: { Accept: "application/json", Authorization: this.#authorization },
          redirect: "manual",
          cache: "no-store",
          signal,
        });
        if (!response.ok) {
          const status = response.status;
          const message = [400, 404].includes(status) ? await response.text() : "";
          if (!message) await response.body?.cancel();
          const incompatible =
            /VssVersionNotSupportedException|VssResourceVersionNotSupportedException|VssInvalidApiVersionException|(?:api|resource) version (?:is not supported|specified is (?:invalid|not supported))/iu.test(
              message,
            );
          last = new ApiError(
            family,
            status,
            status === 429
              ? "Azure DevOps rate-limited the request. Try again later."
              : status >= 300 && status < 400
                ? "Azure DevOps redirected the request. Check the URL and PAT; redirects are blocked."
                : status === 400
                  ? this.#describeBadRequest(path, url, message)
                  : `Azure DevOps returned HTTP ${status}. Check connectivity, project access, and PAT scopes.`,
            incompatible,
          );
          if (incompatible) continue;
          throw last;
        }
        if (!response.headers.get("content-type")?.includes("json")) {
          await response.body?.cancel();
          throw new ApiError(family, 401, "Expected Azure DevOps JSON. Check the PAT and sign-in configuration.");
        }
        const body = await response.text();
        const token = this.#token;
        if (body.includes(token) || body.includes(this.#authorization.slice(6))) {
          throw new ApiError(family, 0, "A response contained authentication material and was discarded.");
        }
        const decoded: unknown = JSON.parse(body);
        const canonical = JSON.stringify(decoded);
        if (canonical.includes(token) || canonical.includes(this.#authorization.slice(6))) {
          throw new ApiError(family, 0, "A response contained authentication material and was discarded.");
        }
        const parsed = schema.safeParse(decoded, { reportInput: true });
        if (!parsed.success) {
          const { request, safe } = this.#requestDiagnostic(path, url);
          // Build schemas have fixed field names; other families can include response-supplied map keys.
          const detail = safe(describeMismatch(parsed.error.issues, family === "build")) ?? "Validation failed.";
          throw new ApiError(
            family,
            0,
            `Azure DevOps returned an unexpected response shape (HTTP ${response.status}) for ${request}. ${detail}`,
          );
        }
        this.#versions.set(versionKey, version);
        return { data: parsed.data, next: response.headers.get("x-ms-continuationtoken") ?? undefined };
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(family, 0, signal.aborted ? "The request timed out." : "Network or JSON decoding failed.");
      }
    }
    throw last ?? new ApiError(family, 0, "No compatible API version.");
  }

  async list<T>(
    family: Family,
    path: string,
    item: z.ZodType<T>,
    options: GetOptions & {
      paging?: "offset" | "token";
      topKey?: "$top" | "top";
      pageSize?: number;
      maxPages?: number;
      recentPages?: number;
    } = {},
  ): Promise<T[]> {
    const schema = z.union([z.object({ value: z.array(item) }).transform(({ value }) => value), z.array(item)]);
    const items: T[] = [];
    const tokens = new Set<string>();
    const size = options.pageSize ?? 100;
    let next: string | undefined;
    const pages = options.maxPages ?? 250;
    for (let page = 0; page < pages; page++) {
      const { data, next: token } = await this.get(family, path, schema, {
        ...options,
        query: {
          ...options.query,
          ...(options.paging && { [options.topKey ?? "$top"]: size }),
          ...(options.paging === "offset" && { $skip: items.length }),
          ...(options.paging === "token" && { continuationToken: next }),
        },
      });
      items.push(...data);
      if (options.recentPages === page + 1) return items;
      if (options.paging === "offset" && data.length && page + 1 < pages) continue;
      if (options.paging === "offset" && data.length) break;
      if (options.paging === "token" && token) {
        if (tokens.has(token)) throw new ApiError(family, 0, "Azure DevOps returned a repeated continuation token.");
        tokens.add(token);
        next = token;
        continue;
      }
      return items;
    }
    throw new ApiError(family, 0, "The response exceeded the pagination safety limit.");
  }
}
