/**
 * Lumantir client: one HTTPS POST per call to the Lumantir MCP endpoint, authenticated with your `lum_...` key.
 *
 * Single file, no dependencies. Works anywhere a fetch-like function exists (Node 18+, Electron, mobile webviews).
 * Pass your own `fetch` to route requests through a host API (for example Obsidian's `requestUrl`).
 */

export const DEFAULT_URL = "https://lumantir.com/mcp";
export const KEY_URL = "https://lumantir.com/en/agente/";
export const PROTOCOL_VERSION = "2025-06-18";
export const CLIENT_VERSION = "0.1.0";

// ------------------------------------------------------------------------------------------------------------- errors
/** Anything that kept Lumantir from answering. */
export class LumantirError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LumantirError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Missing, invalid or revoked key. */
export class AuthError extends LumantirError {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

/** The tool is not part of your plan. */
export class PlanError extends LumantirError {
  constructor(message: string) {
    super(message);
    this.name = "PlanError";
  }
}

/** Too many requests for now. `retryAfter` is in seconds, when known. */
export class RateLimitError extends LumantirError {
  retryAfter: number | null;
  constructor(message: string, retryAfter: number | null = null) {
    super(message);
    this.name = "RateLimitError";
    this.retryAfter = retryAfter;
  }
}

/** The server does not offer this tool (yet). */
export class ToolUnavailable extends LumantirError {
  constructor(message: string) {
    super(message);
    this.name = "ToolUnavailable";
  }
}

/** This piece of data is not available right now. */
export class DataUnavailable extends LumantirError {
  constructor(message: string) {
    super(message);
    this.name = "DataUnavailable";
  }
}

export const MSG_NO_KEY = `No Lumantir key. Get yours at ${KEY_URL} and add it in the settings.`;
export const MSG_BAD_KEY = `This Lumantir key is invalid or revoked. Get a new one at ${KEY_URL}`;
export const MSG_UNAVAILABLE = "This Lumantir data is not available right now. Try again in a few minutes.";
export const MSG_PLAN = "This part needs the Agents plan. See the plans at " + KEY_URL;
export const MSG_RATE = "Lumantir asks you to slow down a little. Try again in a minute.";
export const WHATIF_NOTE =
  "These are the Oracle's closest forecasts. The full what-if simulation runs on lumantir.com.";
export const MSG_DAY = "This key has used today's requests. The limit resets at midnight UTC. More room: " + KEY_URL;

function classify(text: string, retryAfter: number | null): LumantirError {
  const t = text.toLowerCase();
  if (t.includes("paid plan") || t.includes("planos pagos")) return new PlanError(MSG_PLAN);
  if (t.includes("today's") || t.includes("de hoje")) return new RateLimitError(MSG_DAY, retryAfter);
  if (t.includes("too many") || t.includes("muitos pedidos") || t.includes("slowed") || t.includes("ritmo reduzido"))
    return new RateLimitError(MSG_RATE, retryAfter);
  if (t.includes("unknown tool") || t.includes("not found")) return new ToolUnavailable(text);
  return new LumantirError(text);
}

// ------------------------------------------------------------------------------------------------------------- results
/** One block of an answer: a title, the ready-made sentence and a few short points. */
export interface Section {
  key: string;
  title: string;
  text: string;
  points: string[];
  /** True when the plan does not include it. */
  locked: boolean;
}

/** What `watch`, `worry`, `whatif` and `briefing` return. */
export interface Report {
  kind: "watch" | "worry" | "whatif" | "briefing";
  subject: string;
  headline: string;
  sections: Section[];
  updatedAt: string | null;
}

export interface Forecast {
  question: string;
  due: string | null;
  chancePct: number | null;
  area: string | null;
}

export interface Level {
  id: string;
  level: number | null;
  label: string;
  where: string;
}

/** What `now()` returns: the state of the world right now. */
export interface World {
  answer: string;
  riskLevel: number | null;
  riskName: string;
  riskOf: number;
  updatedAt: string | null;
  why: string[];
  title: string;
  summary: string;
  watch: string[];
  forecasts: Forecast[];
  levels: Level[];
  warArrow: string | null;
  warChancePct: number | null;
}

function section(key: string, title: string, text = "", points: string[] = [], locked = false): Section {
  return { key, title, text, points, locked };
}

// ------------------------------------------------------------------------------------------------------------- regions
export interface RegionNames {
  area?: string;
  tension?: string;
  country?: string;
  events?: string;
}

/** Friendly names accepted by `watch`. Each maps to the names the tools understand. */
export const REGIONS: Record<string, RegionNames> = {
  hormuz: { area: "ormuz", tension: "golfo_persico", events: "oriente_medio" },
  "strait of hormuz": { area: "ormuz", tension: "golfo_persico", events: "oriente_medio" },
  "persian gulf": { area: "golfo_persico", tension: "golfo_persico", events: "oriente_medio" },
  gulf: { area: "golfo_persico", tension: "golfo_persico", events: "oriente_medio" },
  "red sea": { area: "mar_vermelho", events: "oriente_medio" },
  "bab el mandeb": { area: "bab_el_mandeb", events: "oriente_medio" },
  "bab-el-mandeb": { area: "bab_el_mandeb", events: "oriente_medio" },
  suez: { area: "suez", events: "oriente_medio" },
  "black sea": { area: "mar_negro", tension: "mar_negro", events: "europa" },
  bosphorus: { area: "bosforo", tension: "mar_negro", events: "europa" },
  baltic: { area: "baltico_leste", tension: "baltico", events: "europa" },
  "baltic sea": { area: "baltico_leste", tension: "baltico", events: "europa" },
  taiwan: { area: "Taiwan", tension: "taiwan", country: "Taiwan", events: "asia" },
  "taiwan strait": { area: "Taiwan", tension: "taiwan", country: "Taiwan", events: "asia" },
  malacca: { area: "malaca", events: "asia" },
  panama: { area: "panama", country: "Panama", events: "americas" },
  "panama canal": { area: "panama", events: "americas" },
  "middle east": { events: "oriente_medio" },
  europe: { events: "europa" },
  africa: { events: "africa" },
  asia: { events: "asia" },
  oceania: { events: "oceania" },
  americas: { events: "americas" },
  ocean: { events: "oceano" },
};

/** Lower-case, single-spaced form used to look a region up in `REGIONS`. */
export function regionKey(region: string): string {
  return region.trim().toLowerCase().replace(/\s+/g, " ");
}

/** True when the name is one of the friendly region names in `REGIONS`. */
export function isKnownRegion(region: string): boolean {
  return Object.prototype.hasOwnProperty.call(REGIONS, regionKey(region));
}

/** A region name in plain words -> the names each tool understands. Unknown names are tried as a country/area. */
export function resolveRegion(region: string): RegionNames {
  const key = regionKey(region);
  if (isKnownRegion(key)) return { ...REGIONS[key] };
  const r = region.trim();
  return { area: r, tension: r, country: r };
}

function points(items: unknown, limit = 4): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((x) => (x === null || x === undefined ? "" : String(x).trim()))
    .filter((x) => x)
    .slice(0, limit);
}

// ------------------------------------------------------------------------------------------------------------- transport
/** The smallest part of a fetch Response the client needs. */
export interface FetchLikeResponse {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export interface FetchLikeInit {
  method: string;
  headers: Record<string, string>;
  body: string;
  signal?: unknown;
}

/** Any function shaped like `fetch(url, init)`. */
export type FetchLike = (url: string, init: FetchLikeInit) => Promise<FetchLikeResponse>;

export interface LumantirOptions {
  apiKey?: string | null;
  baseUrl?: string | null;
  /** Milliseconds before a request is abandoned. Default 30 s. */
  timeoutMs?: number;
  /** "en" (default) or "pt". */
  language?: string;
  /** Your own fetch; defaults to the global one. */
  fetch?: FetchLike;
  /** Reuse an identical answer for this long (ms). Default 60 s; 0 turns the cache off. */
  cacheTtlMs?: number;
  /** Sent as User-Agent where the host allows it. */
  userAgent?: string;
  /** Clock for the cache (tests). */
  now?: () => number;
}

/** Host timers and abort, looked up at run time so the file needs neither DOM nor Node type definitions. */
interface Timers {
  AbortController?: new () => { signal: unknown; abort(): void };
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ------------------------------------------------------------------------------------------------------------- client
/**
 * Talk to Lumantir with your key.
 *
 *     const lm = new Lumantir({ apiKey: "lum_..." });
 *     const world = await lm.now();
 */
export class Lumantir {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly language: "en" | "pt";
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;
  private readonly cacheTtlMs: number;
  private readonly userAgent: string;
  private readonly clock: () => number;
  private readonly cache = new Map<string, { at: number; data: Json }>();
  private nextId = 1;

  constructor(options: LumantirOptions = {}) {
    this.apiKey = (options.apiKey || "").trim();
    this.baseUrl = (options.baseUrl || DEFAULT_URL).replace(/\/+$/, "");
    this.language = options.language === "pt" ? "pt" : "en";
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.cacheTtlMs = options.cacheTtlMs ?? 60_000;
    this.userAgent = options.userAgent || `lumantir-js/${CLIENT_VERSION}`;
    this.clock = options.now || (() => Date.now());
    const globalFetch = (globalThis as unknown as { fetch?: FetchLike }).fetch;
    const f = options.fetch || globalFetch;
    if (!f) throw new LumantirError("No fetch function available. Pass one in the options.");
    this.fetchFn = options.fetch ? f : (url, init) => (globalFetch as FetchLike)(url, init);
  }

  /** Forget cached answers. */
  clearCache(): void {
    this.cache.clear();
  }

  // ------------------------------------------------------------------ low level
  /** Call one Lumantir tool and return its JSON answer (raw field names, as the server sends them). */
  async call(tool: string, args: Record<string, unknown> = {}): Promise<Json> {
    if (!this.apiKey) throw new AuthError(MSG_NO_KEY);
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args)) if (v !== null && v !== undefined) clean[k] = v;
    if (!("lingua" in clean)) clean.lingua = this.language;

    const cacheKey = tool + "\u0000" + JSON.stringify(clean, Object.keys(clean).sort());
    if (this.cacheTtlMs > 0) {
      const hit = this.cache.get(cacheKey);
      if (hit && this.clock() - hit.at < this.cacheTtlMs) return hit.data;
    }

    const body = { jsonrpc: "2.0", id: this.nextId++, method: "tools/call", params: { name: tool, arguments: clean } };
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": PROTOCOL_VERSION,
      "Accept-Language": this.language,
      "User-Agent": this.userAgent,
    };

    let res: FetchLikeResponse;
    let text: string;
    const g = globalThis as unknown as Timers;
    const ctrl = g.AbortController ? new g.AbortController() : null;
    const timer = ctrl && g.setTimeout ? g.setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    try {
      res = await this.fetchFn(this.baseUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: ctrl?.signal,
      });
      text = await res.text();
    } catch (e) {
      const why = e instanceof Error ? (e.name === "AbortError" ? "timed out" : describe(e)) : String(e);
      throw new LumantirError(`Could not reach Lumantir: ${why}`);
    } finally {
      if (timer !== null && g.clearTimeout) g.clearTimeout(timer);
    }

    const retry = toInt(res.headers.get("retry-after"));
    if (res.status === 401) throw new AuthError(MSG_BAD_KEY);
    if (res.status === 429) throw new RateLimitError(MSG_RATE, retry);
    if (res.status >= 400) throw new LumantirError(`Lumantir answered HTTP ${res.status}.`);

    const msg = parseBody(res.headers.get("content-type") || "", text);
    if (msg.error) {
      const err = msg.error;
      const etext = String((err && err.message) || (typeof err === "object" ? JSON.stringify(err) : err));
      if ((err.code === -32601 || err.code === -32602) && etext.toLowerCase().includes(tool.toLowerCase()))
        throw new ToolUnavailable(etext);
      throw classify(etext, retry);
    }
    const result: Json = msg.result || {};
    const rtext = (Array.isArray(result.content) ? result.content : [])
      .filter((c: Json) => c && c.type === "text")
      .map((c: Json) => c.text || "")
      .join("");
    if (result.isError) throw classify(rtext, retry);

    let data: unknown = result.structuredContent;
    if (!isObject(data) || Object.keys(data).length === 0) {
      try {
        data = JSON.parse(rtext);
      } catch {
        data = { resposta: rtext };
      }
    }
    if (!isObject(data)) data = { resposta: String(data) };
    const d = data as Json;
    if (d.erro && !d.resposta) throw new DataUnavailable(MSG_UNAVAILABLE);
    if (this.cacheTtlMs > 0) this.cache.set(cacheKey, { at: this.clock(), data: d });
    return d;
  }

  /** Tools the plan refused (or the server lacks) are not asked again for a few hours: it saves your requests. */
  private skip = new Map<string, number>();

  private skipped(tool: string): boolean {
    const t = this.skip.get(tool);
    return t !== undefined && Date.now() - t < 6 * 3600 * 1000;
  }

  /** [answer, locked]. Plan refusals become locked sections instead of failing the whole report. */
  private async attempt(tool: string, args: Record<string, unknown>): Promise<[Json | null, boolean]> {
    if (this.skipped(tool)) return [null, true];
    try {
      return [await this.call(tool, args), false];
    } catch (e) {
      if (e instanceof PlanError) {
        this.skip.set(tool, Date.now());
        return [null, true];
      }
      if (e instanceof DataUnavailable) return [null, false];
      throw e;
    }
  }

  /** One part of a report: missing data or a plan refusal leaves that part out instead of failing the report. */
  private async soft(tool: string, args: Record<string, unknown> = {}): Promise<Json> {
    return (await this.attempt(tool, args))[0] || {};
  }

  // ------------------------------------------------------------------ the five commands
  /** The state of the world right now: risk from 1 to 5, the day's brief and what to watch. */
  async now(): Promise<World> {
    return worldFrom(await this.call("estado_do_mundo"));
  }

  /** What to watch in a region right now: tension, conflict, sky, sea and the last 24 hours. */
  async watch(region: string): Promise<Report> {
    const r = resolveRegion(region);
    const sections: Section[] = [];
    if (r.tension) {
      const [d, locked] = await this.attempt("tensao", { regiao: r.tension });
      if (locked) sections.push(section("tension", "Tension", MSG_PLAN, [], true));
      else if (d && d.regiao) {
        const x = d.regiao || {};
        sections.push(
          section("tension", "Tension", d.resposta || "", x.nivel !== "calmo" ? points([d.como_ler], 1) : []),
        );
      }
    }
    if (r.country) {
      const d = await this.soft("guerras", { pais: r.country });
      if (d.pais) {
        const ev: Json[] = (d.eventos_24h || {}).principais || [];
        sections.push(
          section(
            "conflict",
            "Conflict",
            d.resposta || "",
            points(
              ev.filter((e) => e && e.lugar).map((e) => `${e.lugar} · ${e.quando}`),
              3,
            ),
          ),
        );
      }
    }
    if (r.area) {
      for (const [tool, key, title] of [
        ["ceu", "sky", "Sky"],
        ["navios", "sea", "Sea"],
      ]) {
        const [d, locked] = await this.attempt(tool, { area: r.area, limite: 5 });
        if (locked) sections.push(section(key, title, MSG_PLAN, [], true));
        else if (d && d.area) sections.push(section(key, title, d.resposta || ""));
      }
    }
    const evArgs: Record<string, unknown> = r.events ? { regiao: r.events } : { pais: r.country };
    if (evArgs.regiao || evArgs.pais) {
      const d = await this.soft("eventos", { horas: 24, limite: 5, ...evArgs });
      const ev: Json[] = d.eventos || [];
      if (d.resposta)
        sections.push(
          section(
            "events",
            "Last 24 hours",
            d.resposta || "",
            points(
              ev.filter((e) => e && e.titulo).map((e) => `${e.titulo} · ${e.quando}`),
              5,
            ),
          ),
        );
    }
    const open = sections.filter((s) => !s.locked && s.text);
    const headline = open.length
      ? open[0].text
      : `Nothing found for “${region}”. Try a strait, a sea, a country or a world region.`;
    return { kind: "watch", subject: region, headline, sections, updatedAt: null };
  }

  /** Should I worry about this? The Oracle's dated forecasts, market arrows and conflict outlook on a topic. */
  async worry(topic: string): Promise<Report> {
    const sections: Section[] = [];
    const d = await this.soft("previsoes", { busca: topic, limite: 5 });
    const fc: Json[] = d.previsoes || [];
    if (fc.length)
      sections.push(section("forecasts", "The Oracle's forecasts", d.resposta || "", fc.slice(0, 4).map(forecastLine)));
    const m = await this.soft("mercados", { busca: topic, limite: 3 });
    if (Array.isArray(m.itens) && m.itens.length)
      sections.push(section("markets", "Markets", m.resposta || "", m.itens.slice(0, 3).map(marketLine)));
    const g = await this.soft("guerras", { pais: topic });
    if (g.pais) sections.push(section("conflict", "Conflict", g.resposta || ""));
    const headline = sections.length
      ? sections[0].text
      : `Nothing on the Oracle's radar for “${topic}” right now. Try a country, a market or a shorter word.`;
    return { kind: "worry", subject: topic, headline, sections, updatedAt: null };
  }

  /**
   * What if…? Simulates a shock (a strait, port or canal closing) and who feels it, when the plan includes it.
   * Otherwise, the Oracle's forecasts closest to the shock.
   */
  async whatif(shock: string, days?: number | null): Promise<Report> {
    try {
      if (this.skipped("e_se")) throw new ToolUnavailable("e_se");
      const d = await this.call("e_se", { choque: shock, dias: days });
      return {
        kind: "whatif",
        subject: shock,
        headline: d.resposta || "",
        sections: [section("simulation", "Simulation", d.resposta || "", points(d.porque, 6))],
        updatedAt: d.atualizado_em ?? null,
      };
    } catch (e) {
      if (!(e instanceof ToolUnavailable || e instanceof PlanError)) throw e;
      if (!this.skip.has("e_se")) this.skip.set("e_se", Date.now());
    }
    const sections: Section[] = [];
    for (const word of keywords(shock).slice(0, 2)) {
      const d = await this.soft("previsoes", { busca: word, limite: 4 });
      if (Array.isArray(d.previsoes) && d.previsoes.length) {
        sections.push(
          section(
            "forecasts",
            `Forecasts about “${word}”`,
            d.resposta || "",
            d.previsoes.slice(0, 4).map(forecastLine),
          ),
        );
        break;
      }
    }
    const headline = sections.length ? sections[0].text : `No forecast close to “${shock}” yet.`;
    sections.push(section("note", "Simulation", WHATIF_NOTE));
    return { kind: "whatif", subject: shock, headline, sections, updatedAt: null };
  }

  /** Today's briefing in 5 short answers: risk, hottest conflicts, markets, what to watch, the track record. */
  async briefing(): Promise<Report> {
    const w = await this.call("estado_do_mundo");
    const g = await this.soft("guerras");
    const m = await this.soft("mercados", { grupo: "principais", limite: 3 });
    const p = await this.soft("placar");
    const brief: Json = w.resumo_do_dia || {};
    const risk: Json = w.risco || {};
    const hot: Json[] = (g.pontos_quentes || []).slice(0, 3);
    const sections: Section[] = [
      section("risk", `Risk ${risk.nivel ?? "?"}/${risk.de ?? 5}`, w.resposta || "", points(w.porque, 3)),
      section(
        "conflicts",
        "Hottest conflicts",
        g.resposta || "",
        hot.map((q) => `${q.nome}: ${arrow(q.seta_3m)} in 3 months (${q.chance_3m_pct}%)`),
      ),
      section("markets", "Markets, 1 month", m.resposta || "", (m.itens || []).slice(0, 3).map(marketLine)),
      section("watch", "What to watch", "", points(brief.o_que_observar, 3)),
      section("track", "Track record", p.resposta || ""),
    ];
    return {
      kind: "briefing",
      subject: String(brief.data || "today"),
      headline: String(brief.titulo || w.resposta || ""),
      sections,
      updatedAt: w.atualizado_em ?? null,
    };
  }
}

// ------------------------------------------------------------------------------------------------------------- helpers
/** Build a `World` from a raw `estado_do_mundo` answer (useful with a cached answer). */
export function worldFrom(d: Json): World {
  const risk: Json = d.risco || {};
  const brief: Json = d.resumo_do_dia || {};
  const war: Json = d.guerra_no_mundo_3_meses || {};
  const levels: Json[] = (d.niveis_da_vida || {}).itens || [];
  return {
    answer: d.resposta || "",
    riskLevel: risk.nivel ?? null,
    riskName: String(risk.nome || ""),
    riskOf: parseInt(String(risk.de || 5), 10) || 5,
    updatedAt: d.atualizado_em ?? null,
    why: points(d.porque, 5),
    title: String(brief.titulo || ""),
    summary: String(brief.texto || ""),
    watch: points(brief.o_que_observar, 3),
    forecasts: (brief.previsoes || []).map((p: Json) => ({
      question: p.pergunta || "",
      due: p.vence_em ?? null,
      chancePct: p.chance_pct ?? null,
      area: p.area ?? null,
    })),
    levels: levels.map((x) => ({
      id: String(x.id || ""),
      level: x.nivel ?? null,
      label: String(x.rotulo || ""),
      where: String(x.onde || ""),
    })),
    warArrow: war.seta ?? null,
    warChancePct: war.chance_pct ?? null,
  };
}

function isObject(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function describe(e: Error): string {
  const cause = (e as { cause?: unknown }).cause;
  if (cause instanceof Error && cause.message) return `${e.message} (${cause.message})`;
  return e.message || e.name;
}

function toInt(v: string | null): number | null {
  if (v === null || v === undefined) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

function parseBody(ctype: string, text: string): Json {
  if (ctype.includes("text/event-stream")) {
    let last: Json = {};
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        try {
          last = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
      }
    }
    return last;
  }
  let msg: unknown;
  try {
    msg = JSON.parse(text);
  } catch {
    throw new LumantirError("Lumantir sent an answer that is not JSON.");
  }
  if (!isObject(msg)) throw new LumantirError("Unexpected answer from Lumantir.");
  if ("erro" in msg && !("result" in msg)) throw new LumantirError(String(msg.erro));
  return msg;
}

/** English names for the life levels (the server sends short internal ids). */
export const LEVEL_NAMES: Record<string, string> = {
  guerra: "War",
  calor: "Heat",
  co2: "CO2",
  dengue: "Dengue",
  violencia: "Violence",
  terremotos: "Earthquakes",
  medo: "Fear",
  hackers: "Cyberattacks",
  inflacao: "Inflation",
  dolar: "Dollar",
  alimentos: "Food",
  food: "Food",
  sea: "Sea traffic",
  power: "Power",
};

const PLACE_NAMES: Record<string, string> = { mundo: "world", br: "Brazil", brasil: "Brazil" };

/** A level's name in English, or "" when the id is unknown (never shows a raw internal id). */
export function levelName(l: Level): string {
  return LEVEL_NAMES[String(l.id || "").toLowerCase()] || "";
}

/** Where a level applies, in English. */
export function levelPlace(l: Level): string {
  const w = String(l.where || "").trim();
  return PLACE_NAMES[w.toLowerCase()] || w;
}

export const ARROWS: Record<string, string> = {
  sobe: "up",
  desce: "down",
  igual: "flat",
  lado: "sideways",
  mais: "more war",
  menos: "less war",
};

export function arrow(s: unknown): string {
  const k = String(s ?? "").toLowerCase();
  return ARROWS[k] ?? (s ? String(s) : "—");
}

export function forecastLine(p: Json): string {
  const c = p.chance_oraculo_pct;
  let tail: string;
  if ((c === null || c === undefined) && p.valor_oraculo !== null && p.valor_oraculo !== undefined)
    tail = `${p.valor_oraculo}`;
  else if (c !== null && c !== undefined) tail = c >= 50 ? `${c}% yes` : `${100 - c}% no`;
  else tail = "—";
  return `${p.pergunta ?? ""} → ${tail}, due ${p.vence_em ?? "?"}`;
}

export function marketLine(i: Json): string {
  const s: Json = (i.setas || {})["1m"] || {};
  const c = s.chance_subir_pct;
  const side = c === null || c === undefined ? "—" : c >= 50 ? `${c}% up` : `${100 - c}% not up`;
  return `${i.nome ?? ""}: ${arrow(s.seta)} (${side})`;
}

const STOP = new Set(
  (
    "what if the a an of for to in on and or closes closed close closing days day weeks week months month " +
    "is are be gets goes down shut shuts blocked"
  ).split(" "),
);

/** Meaningful words of a sentence, longest first (stable for equal lengths). */
export function keywords(text: string): string[] {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}_'-]+/gu) || []).filter(
    (w) => !STOP.has(w) && !/^\p{N}+$/u.test(w) && [...w].length >= 3,
  );
  const unique = Array.from(new Set(words));
  return unique
    .map((w, i) => ({ w, i }))
    .sort((a, b) => [...b.w].length - [...a.w].length || a.i - b.i)
    .map((x) => x.w);
}
