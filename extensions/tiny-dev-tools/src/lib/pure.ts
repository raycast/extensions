/**
 * 纯逻辑库：与 Raycast UI 完全解耦，可独立测试
 */

import { createHash, createHmac, randomBytes, createPublicKey, verify as cryptoVerify, X509Certificate, type KeyObject, constants } from "node:crypto";
const crypto = { verify: cryptoVerify, X509Certificate, createPublicKey };
void constants;

// ---------- 时间戳 ----------

export type TsUnit = "s" | "ms" | "us";

export interface TsInput {
  unit: TsUnit;
  value: number; // 原始数值
  date: Date;    // 归一化到 ms 的 Date
}

/** 识别时间戳文本：支持 s/ms/us 自动判断；纯数字尾缀强制单位；空串返回 null */
export function parseTimestamp(input: string): TsInput | null {
  const t = input.trim();
  if (!t || !/^-?\d+$/.test(t)) return null;
  const n = Number(t);
  const len = t.replace("-", "").length;

  let unit: TsUnit;
  if (len >= 16) unit = "us";
  else if (len >= 13) unit = "ms";
  else unit = "s";

  const ms = unit === "s" ? n * 1000 : unit === "ms" ? n : Math.round(n / 1000);
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return null; // 超出 Date 范围：按无法解析处理，不让无效 Date 流向格式化
  return { unit, value: n, date };
}

/** 支持 "1699999999" / "1699999999123" / "2026-11-03 12:30:30" / ISO / 相对表达式("-1h" "+3d") */
export function parseDateInput(input: string): Date | null {
  const t = input.trim();
  if (!t) return null;

  // 纯数字 → 时间戳
  if (/^-?\d+$/.test(t)) return parseTimestamp(t)?.date ?? null;

  // 相对表达式：±Nd/Nh/Nm/Ns/Nw（可组合，如 -1d2h）
  const rel = t.match(/^([+-])((?:\d+[smhdw])+)\/?$/i);
  if (rel) {
    const sign = rel[1] === "-" ? -1 : 1;
    let ms = 0;
    for (const m of rel[2].matchAll(/(\d+)([smhdw])/gi)) {
      const v = parseInt(m[1], 10);
      const k = { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[m[2].toLowerCase() as "s" | "m" | "h" | "d" | "w"];
      ms += v * k;
    }
    return new Date(Date.now() + sign * ms);
  }

  // 标准日期字符串
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

/** 补零 */
const p2 = (n: number) => String(n).padStart(2, "0");

/** 本地时间 YYYY-MM-DD HH:mm:ss */
export function fmtLocal(d: Date): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

/** UTC 时间 YYYY-MM-DD HH:mm:ss */
export function fmtUTC(d: Date): string {
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

/** ISO 8601（含时区） */
export function fmtISO(d: Date): string {
  return d.toISOString();
}

/** 相对现在的人性化描述 */
export function fmtRelative(d: Date, now = new Date()): string {
  const diff = d.getTime() - now.getTime();
  const past = diff < 0;
  let s = Math.abs(diff) / 1000;
  if (s < 5) return "just now";
  const parts: string[] = [];
  const units: Array<[number, string]> = [
    [86400 * 365, "year"],
    [86400 * 30, "month"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
    [1, "second"],
  ];
  for (const [sec, label] of units) {
    if (s >= sec) {
      const n = Math.floor(s / sec);
      parts.push(`${n} ${label}${n > 1 ? "s" : ""}`);
      s %= sec;
    }
    if (parts.length === 2) break;
  }
  return parts.length ? (past ? `${parts.join(" ")} ago` : `in ${parts.join(" ")}`) : "just now";
}

// ---------- URL 编解码 ----------

export interface DecodeResult {
  text: string;
  /** 经过了几轮解码（0 = 未变化） */
  rounds: number;
}

/** 智能解码：循环 decodeURIComponent 直到不再变化或抛错；上限 5 轮防死循环 */
export function smartDecode(input: string): DecodeResult {
  let text = input;
  let rounds = 0;
  while (rounds < 5) {
    let next: string;
    try {
      next = decodeURIComponent(text);
    } catch {
      break; // 非法序列，停在上一次结果
    }
    if (next === text) break;
    text = next;
    rounds++;
  }
  return { text, rounds };
}

// ---------- JSON ----------

/** 递归按 Key 排序（对象按字典序；数组保持顺序） */
export function sortKeysDeep<T>(v: T): T {
  if (Array.isArray(v)) return v.map(sortKeysDeep) as unknown as T;
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      Object.defineProperty(o, k, {
        value: sortKeysDeep((v as Record<string, unknown>)[k]),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return o as T;
  }
  return v;
}

/** 判别联合：失败时一定带 error，成功时一定没有——由类型系统保证，调用方无需非空断言 */
export type JsonOutcome =
  | { ok: true; text: string }
  | { ok: false; text: string; error: { message: string; position?: number; line?: number; column?: number } };

/** JSON 格式化：indent 为 0 表示压缩；sort 为 true 时递归排序 Key */
export function formatJson(raw: string, indent: number, sort: boolean): JsonOutcome {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // 提取 "position N" 以计算行列
    let position: number | undefined;
    const m = msg.match(/position (\d+)/);
    if (m) position = parseInt(m[1], 10);
    let line: number | undefined;
    let column: number | undefined;
    if (position !== undefined) {
      line = 1;
      column = position + 1;
      for (let i = 0; i < position && i < raw.length; i++) {
        if (raw[i] === "\n") {
          line++;
          column = position - i;
        }
      }
    }
    return { ok: false, text: msg, error: { message: msg, position, line, column } };
  }
  const value = sort ? sortKeysDeep(data) : data;
  return { ok: true, text: JSON.stringify(value, null, indent || undefined) + (indent ? "\n" : "") };
}

// ---------- Base64 ----------

const B64CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** UTF-8 安全的 Base64 编码（输出可加 padding） */
export function b64Encode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += B64CHARS[b0 >> 2];
    out += B64CHARS[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 === undefined ? "=" : B64CHARS[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 === undefined ? "=" : B64CHARS[b2 & 63];
  }
  return out;
}

/** Base64 解码（容忍 URL-safe 字符与缺失 padding），失败抛 Error */
export function b64Decode(input: string): string {
  const s = input.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "").replace(/=+$/, "");
  if (!s) return "";
  if (!/^[A-Za-z0-9+/]*$/.test(s)) throw new Error("Invalid Base64 character");
  if (s.length % 4 === 1) throw new Error("Invalid Base64 length (len % 4 === 1)");

  const bytes: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const c0 = B64CHARS.indexOf(s[i]);
    const c1 = B64CHARS.indexOf(s[i + 1]);
    const c2 = s[i + 2] ? B64CHARS.indexOf(s[i + 2]) : -1;
    const c3 = s[i + 3] ? B64CHARS.indexOf(s[i + 3]) : -1;
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

// ---------- 哈希 ----------

export type HashAlgo = "md5" | "sha1" | "sha256" | "sha512";

/** 文本哈希（UTF-8），hex 小写输出。算法正确性由 Node 标准库保证 */
export function hashText(text: string, algo: HashAlgo): string {
  return createHash(algo).update(text, "utf8").digest("hex");
}

/** HMAC-SHA256（密钥按 UTF-8 文本处理，不做 hex 解码），hex 小写输出 */
export function hmacSha256(key: string, text: string): string {
  return createHmac("sha256", key).update(text, "utf8").digest("hex");
}

/** 拆分 hash 命令搜索语法：`文本 || 密钥`（首个 || 为分隔符，两侧不 trim；无分隔符时 key 为空串） */
export function parseHashInput(query: string): { text: string; key: string } {
  const idx = query.indexOf("||");
  if (idx === -1) return { text: query, key: "" };
  return { text: query.slice(0, idx), key: query.slice(idx + 2) };
}

// ---------- 密码生成 ----------

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = LOWER.toUpperCase();
const DIGITS = "0123456789";
/** 30→29 字符符号集：排除空格（粘贴断裂）与 " \ | （转义高频冲突），见 design 决策 2 */
const SYMBOLS = "!@#$%^&*()-_=+[]{};:,.<>/?~`'";
/** spec 承诺的排除歧义字符集（易阅读档） */
const AMBIGUOUS = "Il1O0o";

export type PasswordPreset = "say" | "read" | "all";

/** 每档预设的启用字符类（易读出=字母；易阅读=去歧义；全部=四类） */
function classesFor(preset: PasswordPreset): string[] {
  if (preset === "say") return [LOWER, UPPER];
  if (preset === "read")
    return [
      LOWER.split("").filter((c) => !AMBIGUOUS.includes(c)).join(""),
      UPPER.split("").filter((c) => !AMBIGUOUS.includes(c)).join(""),
      DIGITS.split("").filter((c) => !AMBIGUOUS.includes(c)).join(""),
    ];
  return [LOWER, UPPER, DIGITS, SYMBOLS];
}

/** 加密安全整数采样：randomBytes 多字节拒绝采样，返回 [0, max) 均匀分布（无 modulo bias） */
function randInt(max: number): number {
  if (max <= 1) return 0;
  const bytesNeeded = Math.ceil(Math.log2(max) / 8);
  const range = 256 ** bytesNeeded;
  const limit = Math.floor(range / max) * max;
  for (;;) {
    const buf = randomBytes(bytesNeeded);
    let v = 0;
    for (const b of buf) v = v * 256 + b;
    if (v < limit) return v % max;
  }
}

/** 熵估算：count × log2(poolSize)（生成熵，均匀随机下即安全熵） */
export function estimateBits(count: number, poolSize: number): number {
  return count * Math.log2(poolSize);
}

/** 解析长度输入：仅整数十进制串（允许前导零）返回数值，其余（含混合、空格、空串）返回 null；钳制由调用侧执行 */
export function parseLengthInput(query: string): number | null {
  if (!/^\d+$/.test(query)) return null;
  return parseInt(query, 10);
}

/** 密码生成器的有效参数（均为钳制后的值） */
export interface PasswordParams {
  pwdLen: number;
  wordCount: number;
  preset: PasswordPreset;
}

/** 由搜索栏文本与预设算出有效参数：纯数字 → 钳制到各自区间（密码 8–64、词数 3–8）；其余 → 默认（16 / 6） */
export function paramsFor(query: string, preset: PasswordPreset): PasswordParams {
  const parsed = parseLengthInput(query);
  return {
    pwdLen: parsed !== null ? Math.min(Math.max(parsed, 8), 64) : 16,
    wordCount: parsed !== null ? Math.min(Math.max(parsed, 3), 8) : 6,
    preset,
  };
}

/** 有效参数由 prev 变为 next 时，应重新生成哪些行。
 *  密码行依赖 (密码长度, 预设)；passphrase 行依赖词数。各自的参数没变就不动——
 *  `8 → 9` 词数钳在上限 8 不变、只换密码行；`6 → 7` 密码长度钳在下限 8 不变、只换 passphrase 行；
 *  无效输入（解析为 null）回落默认值，有效参数不变则两行都不动 */
export function whichToRegenerate(prev: PasswordParams, next: PasswordParams): { password: boolean; passphrase: boolean } {
  return {
    password: prev.pwdLen !== next.pwdLen || prev.preset !== next.preset,
    passphrase: prev.wordCount !== next.wordCount,
  };
}

/** 随机密码：必含每启用类 ≥1（注入 + Fisher-Yates 洗牌，洗牌亦用 randInt） */
export function generatePassword(opts: { length: number; preset: PasswordPreset }): string {
  const classes = classesFor(opts.preset);
  const len = Math.max(opts.length, classes.length); // 防御：长度低于类数时取类数
  const chars: string[] = [];
  for (const cls of classes) chars.push(cls[randInt(cls.length)]);
  const pool = classes.join("");
  while (chars.length < len) chars.push(pool[randInt(pool.length)]);
  // Fisher-Yates（randInt 驱动）
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** Passphrase：词表均匀选词，连字符连接 */
export function generatePassphrase(wordCount: number, words: string[]): string {
  const picks: string[] = [];
  for (let i = 0; i < wordCount; i++) picks.push(words[randInt(words.length)]);
  return picks.join("-");
}

// ---------- JWT ----------

export const JWT_TIME_CLAIMS = ["exp", "iat", "nbf"] as const;

export interface JwtParts {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  /** 未解码的三段原文（验签需要 header.payload 原文） */
  raw: { header: string; payload: string; signature: string };
}

/** Base64URL 段 → 字符串（文本语义，header/payload 用；容错 -_ 与缺失 padding） */
function b64urlText(seg: string): string | null {
  try {
    return new TextDecoder().decode(b64urlBytes(seg));
  } catch {
    return null;
  }
}

/** Base64URL 段 → 字节（字节语义，signature 用；不可复用 b64Decode——其 U+FFFD 替换破坏字节） */
function b64urlBytes(seg: string): Uint8Array {
  const s = seg.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** 解码 JWT：三段拆分 + Base64URL 解码 + JSON.parse；任何一步失败整体返回 null。
 *  签名段可为空当且仅当 header 的 alg 为 "none"（未签名 JWT 的标准形态 header.payload.）——
 *  因此空签名段的判定须在解析 header 之后进行；header 与 payload 段永不可空 */
export function decodeJwt(token: string): JwtParts | null {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  if (!h || !p) return null;
  const headerText = b64urlText(h);
  const payloadText = b64urlText(p);
  if (headerText === null || payloadText === null) return null;
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(headerText);
    payload = JSON.parse(payloadText);
  } catch {
    return null;
  }
  if (typeof header !== "object" || header === null || Array.isArray(header)) return null;
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  if (!s && (header as Record<string, unknown>).alg !== "none") return null;
  return {
    header: header as Record<string, unknown>,
    payload: payload as Record<string, unknown>,
    raw: { header: h, payload: p, signature: s },
  };
}

/** HS256 验签：对未解码的 header.payload 原文段做 HMAC-SHA256，与签名段字节比对 */
export function verifyHs256(token: string, secret: string): boolean {
  const jwt = decodeJwt(token);
  if (!jwt) return false;
  let sig: Buffer;
  try {
    sig = Buffer.from(b64urlBytes(jwt.raw.signature));
  } catch {
    return false; // 签名段不是合法 Base64URL：按验签失败处理，不让异常打断界面
  }
  const mac = Buffer.from(hmacSha256(secret, `${jwt.raw.header}.${jwt.raw.payload}`), "hex");
  return mac.length === sig.length && mac.equals(sig);
}

/** 非对称验签：RS256 / ES256（ieee-p1363 直验 raw 签名，零格式转换——2026-11-22 实测锚定） */
export function verifyWithKey(token: string, key: KeyObject): boolean {
  const jwt = decodeJwt(token);
  if (!jwt || typeof jwt.header.alg !== "string") return false;
  const data = Buffer.from(`${jwt.raw.header}.${jwt.raw.payload}`);
  try {
    const sig = Buffer.from(b64urlBytes(jwt.raw.signature));
    if (jwt.header.alg === "RS256") return crypto.verify("RSA-SHA256", data, key, sig);
    if (jwt.header.alg === "ES256") return crypto.verify(null, data, { key, dsaEncoding: "ieee-p1363" }, sig);
    return false;
  } catch {
    return false; // 异常兜底：非法签名长度/损坏密钥材料归「签名不符」（design 决策 7）
  }
}

export interface KeyResolve {
  key: KeyObject;
  kind: "pem" | "jwk" | "file";
}

/** 密钥材料识别：PEM（-----BEGIN）/ JWK（{）/ 文件路径（~/、/ 开头，readFile 注入保零 IO）；其余返回 null（非三格式文本） */
export function resolveKeyMaterial(
  raw: string,
  readFile?: (path: string) => string
): KeyResolve | { error: "unparseable" } | null {
  const t = raw.trim();
  if (t.startsWith("-----BEGIN")) {
    try {
      const key = crypto.createPublicKey(t);
      return { key, kind: "pem" };
    } catch {
      try {
        // CERTIFICATE 形态：提取公钥
        const cert = new crypto.X509Certificate(t);
        return { key: cert.publicKey, kind: "pem" };
      } catch {
        return { error: "unparseable" };
      }
    }
  }
  if (t.startsWith("{")) {
    try {
      const jwk = JSON.parse(t) as Record<string, unknown>;
      const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
      return { key, kind: "jwk" };
    } catch {
      return { error: "unparseable" };
    }
  }
  if ((t.startsWith("~") || t.startsWith("/")) && readFile) {
    try {
      const content = readFile(t.startsWith("~") ? t.replace(/^~/, process.env.HOME ?? "~") : t);
      if (!content.trim()) return { error: "unparseable" };
      const nested = resolveKeyMaterial(content); // 递归判定（不传 readFile：内容应已是 PEM/JWK）
      return nested && "key" in nested ? { key: nested.key, kind: "file" } : { error: "unparseable" };
    } catch {
      return { error: "unparseable" }; // 读失败（不存在/不可读）
    }
  }
  return null; // 非三格式文本（内联场景由调用方决定回退语义）
}

/** 验签失败的三种原因（与 spec「错误三分」对应，各归其类、不互相混淆）：
 *  unparseable   公钥无法解析（非 PEM / JWK / 可读路径，或 alg 非 RS256 / ES256）
 *  mismatch      密钥类型与 alg 不匹配（RS256 配了 EC 密钥，或反之）
 *  bad-signature 公钥可解析、类型正确，但签名比对不通过（含签名段非法 Base64URL、签名长度不对） */
export type VerifyResult = { ok: true } | { ok: false; error: "mismatch" | "unparseable" | "bad-signature" };

/** 非对称验签组合层：alg 先分流（HS256 不入内——调用方走 verifyHs256）；
 *  RS/ES256 密钥过 resolveKeyMaterial：类型不匹配 → mismatch；无法解析 → unparseable；
 *  否则真实验签，比对不通过 → bad-signature（走到这一步公钥已解析且类型已对，
 *  verifyWithKey 返回 false 的任何原因——签名被改、密钥不匹配、签名段非法——都只能是签名问题） */
export function verifyAsymmetric(token: string, raw: string, readFile?: (p: string) => string): VerifyResult {
  const jwt = decodeJwt(token);
  if (!jwt || typeof jwt.header.alg !== "string") return { ok: false, error: "unparseable" };
  const alg = jwt.header.alg;
  if (alg !== "RS256" && alg !== "ES256") return { ok: false, error: "unparseable" };

  const resolved = resolveKeyMaterial(raw, readFile);
  if (!resolved) return { ok: false, error: "unparseable" }; // 普通文本密钥
  if ("error" in resolved) return { ok: false, error: resolved.error };

  const keyType = resolved.key.asymmetricKeyType;
  if (alg === "RS256" && keyType !== "rsa") return { ok: false, error: "mismatch" };
  if (alg === "ES256" && keyType !== "ec") return { ok: false, error: "mismatch" };

  return verifyWithKey(token, resolved.key) ? { ok: true } : { ok: false, error: "bad-signature" };
}

/** 非对称验签结果 → 状态行文案（内联与 Form 两条路径共用，错误三分各归其类） */
export function formatVerifyResult(r: VerifyResult, alg: string): string {
  if (r.ok) return "✅ Signature valid";
  if (r.error === "bad-signature") return "❌ Signature mismatch";
  if (r.error === "mismatch") return `⚠ Key type mismatch (${alg} needs an ${alg === "RS256" ? "RSA" : "EC"} key)`;
  return "⚠ Unparseable public key";
}

export type JwtStatusLevel = "expired" | "not-yet-valid" | "valid" | "unknown";

/** 状态判定（顺序优先）：① exp 已过 → expired；② nbf 未到 → not-yet-valid；③ 有 exp → valid；④ 无 exp → unknown。
 *  按秒严格比较：exp 等于当前秒仍为 valid。相对时间直接用 fmtRelative 的返回值——它本身已含方向
 *  （"1 day ago" / "in 1 hour" / "just now"），不再拼接 ago / in / left。调用方须传入时钟 now 以随时间刷新 */
export function jwtStatus(payload: Record<string, unknown>, now: Date = new Date()): {
  level: JwtStatusLevel;
  label: string;
} {
  const nowSec = Math.floor(now.getTime() / 1000);
  const exp = typeof payload.exp === "number" ? payload.exp : undefined;
  const nbf = typeof payload.nbf === "number" ? payload.nbf : undefined;

  if (exp !== undefined && exp < nowSec) {
    return { level: "expired", label: `Expired · ${fmtRelative(new Date(exp * 1000), now)}` };
  }
  if (nbf !== undefined && nbf > nowSec) {
    return { level: "not-yet-valid", label: `Not yet valid · ${fmtRelative(new Date(nbf * 1000), now)}` };
  }
  if (exp !== undefined) {
    return { level: "valid", label: `Valid · ${fmtRelative(new Date(exp * 1000), now)}` };
  }
  return { level: "unknown", label: "No expiry claim" };
}

// ---------- 选中文本预填 detector（纯函数，规则权威见 selection-prefill spec） ----------

/** 共同前置：trim 非空、≤4096、不含 ||（密钥永不来自选中文本） */
function preflight(sel: string): boolean {
  const t = sel.trim();
  return !!t && t.length <= 4096 && !t.includes("||");
}

/** url-codec：含 %XX hex 对，或含 :// 且无空格 */
export function detectUrlEncoded(sel: string): boolean {
  if (!preflight(sel)) return false;
  const t = sel.trim();
  if (/%[0-9a-fA-F]{2}/.test(t)) return true;
  return t.includes("://") && !/\s/.test(t);
}

/** json-format：trim 后以 { 或 [ 开头（现状规则） */
export function detectJson(sel: string): boolean {
  if (!preflight(sel)) return false;
  const t = sel.trim();
  return t.startsWith("{") || t.startsWith("[");
}

/** base64：≥8 字符、仅 Base64 字符集、无空白、解码为合法 UTF-8 文本（无 U+FFFD） */
export function detectBase64(sel: string): boolean {
  if (!preflight(sel)) return false;
  const t = sel.trim();
  if (t.length < 8 || !/^[A-Za-z0-9+/=_-]+$/.test(t)) return false;
  try {
    const decoded = b64Decode(t.replace(/=+$/, ""));
    if (decoded.includes("\uFFFD")) return false;
    return decoded.length > 0 && /[\x20-\x7E\u0080-\uFFFF]/.test(decoded);
  } catch {
    return false;
  }
}

/** timestamp：可选负号纯数字 ≤30 位（现状规则，负号保留） */
export function detectTimestampLike(sel: string): boolean {
  if (!preflight(sel)) return false;
  const t = sel.trim();
  return /^-?\d+$/.test(t) && t.length <= 30;
}

/**
 * 预填注入内容的取舍（input-prefill 契约）：
 * keepWhitespace=true 时返回原文（hash：首尾空白参与哈希计算）；
 * 否则返回 trim 后的文本（其余命令中首尾空白无语义）。
 */
export function pickPrefillText(raw: string, keepWhitespace: boolean): string {
  return keepWhitespace ? raw : raw.trim();
}

/** 一段来源文本是否命中（任一 detector；null 表示该来源读取失败）。
 *  与 pickPrefillCandidate 共用同一判定，避免两处实现不一致 */
export function prefillHits(text: string | null, detectors: Array<(text: string) => boolean>): boolean {
  if (text === null) return false;
  const t = text.trim();
  return !!t && detectors.some((d) => d(t));
}

/** 预填来源的读取结果（单次读取的决策在此，Hook 只负责 IO）。
 *  顺序与主 spec「选中优先、剪贴板回退」一致：选区命中即采用、不读剪贴板；选区读取失败（null）、
 *  为空白、或被 detector 拒绝 → 读剪贴板再过同一组 detector。
 *  多形态命令传 detector 数组：任一命中即采用，再由 classifyPrefill 对同一段原文定形态。
 *  此前 base64 / url-codec 各调两次 Hook 并行读取，两个实例可能读到**不同来源**，注入的文本由到达顺序决定 */
export function pickPrefillCandidate(
  selection: string | null,
  clipboard: string | null,
  detectors: Array<(text: string) => boolean>,
): { raw: string; source: "selection" | "clipboard" } | null {
  if (prefillHits(selection, detectors)) return { raw: selection as string, source: "selection" };
  if (prefillHits(clipboard, detectors)) return { raw: clipboard as string, source: "clipboard" };
  return null;
}

/** 多形态命令的分类：对同一段已选定的文本按固定优先序判定，返回第一个命中的形态；都不命中则 null。
 *  调用方据此选模式，不再以多次读取的到达顺序决定 */
export function classifyPrefill<T>(text: string, rules: Array<{ detect: (t: string) => boolean; kind: T }>): T | null {
  const t = text.trim();
  for (const r of rules) if (r.detect(t)) return r.kind;
  return null;
}

/**
 * 「复制」动作要写入剪贴板的文本；不可写时返回 null。
 * 空串不得写入剪贴板——那会清空用户现有的内容（如 Hash 的 HMAC 行在未提供密钥时为空）。
 * 调用方须先判断再调用 Clipboard.copy，不能依赖 CopyToClipboard 的 onCopy 事后拦截。
 */
export function copyableText(value: string | null | undefined): string | null {
  return value ? value : null;
}

/** hash：任意通过共同前置的文本（hash 语义上任意文本可哈希，无形态规则；用户验收确认要预填） */
export function detectAnyText(sel: string): boolean {
  return preflight(sel);
}

/** jwt-decoder：三段式且每段 ≥4 个 Base64URL 字符 */
export function detectJwt(sel: string): boolean {
  if (!preflight(sel)) return false;
  const parts = sel.trim().split(".");
  if (parts.length !== 3) return false;
  return parts.every((p) => p.length >= 4 && /^[A-Za-z0-9_-]+$/.test(p));
}

// ---------- Case 转换（语义基准 change-case v4，30 用例双库实测锚点见 design） ----------

/** 拆词：按 _ - . 切（空段丢弃）→ 段内大小写边界切（连续大写段归前词，数字贴前词）→ 统一小写 */
export function splitWords(input: string): string[] {
  const words: string[] = [];
  for (const seg of input.split(/[_.\-]+/)) {
    if (!seg) continue;
    // 段内切分：在大写字母前的边界插切点
    // 规则（与 change-case v4 一致）：
    //   小写/数字 → 大写：切（user|Created）
    //   大写 → 大写且下一个是小写：切（XML|Http——连续大写段归前词）
    let current = "";
    for (let i = 0; i < seg.length; i++) {
      const ch = seg[i];
      const prev = seg[i - 1] ?? "";
      const next = seg[i + 1] ?? "";
      const isUpper = ch >= "A" && ch <= "Z";
      const prevIsLowerOrDigit = prev !== "" && (prev >= "a" && prev <= "z" || prev >= "0" && prev <= "9");
      const prevIsUpper = prev >= "A" && prev <= "Z";
      const nextIsLower = next >= "a" && next <= "z";
      if (isUpper && (prevIsLowerOrDigit || (prevIsUpper && nextIsLower))) {
        if (current) words.push(current);
        current = ch;
      } else {
        current += ch;
      }
    }
    if (current) words.push(current);
  }
  return words.map((w) => w.toLowerCase());
}

export interface CaseResult {
  camel: string;
  pascal: string;
  snake: string;
  kebab: string;
  constant: string;
  dot: string;
}

/** 一次拆词，六种格式拼装 */
export function convertCase(input: string): CaseResult {
  const w = splitWords(input);
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  return {
    camel: w.map((x, i) => (i === 0 ? x : cap(x))).join(""),
    pascal: w.map(cap).join(""),
    snake: w.join("_"),
    kebab: w.join("-"),
    constant: w.map((x) => x.toUpperCase()).join("_"),
    dot: w.join("."),
  };
}

/** case-converter detector：合法 case 形态（字母开头，仅字母数字 _ . -，至少一个字母） */
export function detectCaseLike(sel: string): boolean {
  if (!preflight(sel)) return false;
  const t = sel.trim();
  return /^[A-Za-z][A-Za-z0-9_.-]*$/.test(t) && /[A-Za-z]/.test(t);
}

// ---------- JSON → 类型代码（类型树中间态 + 四语言渲染器；规则表唯一权威见 design） ----------

export type NumSub = "int" | "long" | "double";

export type TypeNode =
  | { kind: "object"; name: string; fields: Array<{ name: string; type: TypeNode; optional: boolean }> }
  | { kind: "array"; element: TypeNode | null }
  | { kind: "union"; members: TypeNode[] }
  | { kind: "string" }
  | { kind: "boolean" }
  | { kind: "null" }
  | { kind: "number"; sub: NumSub };

/** 数字档位：解析后数值判定（1.0 → int 档）；精确区间 [-2^31, 2^31-1] / long / double */
function numSub(v: number): NumSub {
  if (Number.isInteger(v)) {
    if (v >= -2147483648 && v <= 2147483647) return "int";
    return "long"; // 超 long 的降级在渲染层判（树层仍记 long）
  }
  return "double";
}

function nodeFromValue(v: unknown): TypeNode {
  if (v === null) return { kind: "null" };
  if (typeof v === "string") return { kind: "string" };
  if (typeof v === "boolean") return { kind: "boolean" };
  if (typeof v === "number") return { kind: "number", sub: numSub(v) };
  if (Array.isArray(v)) return { kind: "array", element: mergeElements(v) };
  return { kind: "object", name: "", fields: objectFields(v as Record<string, unknown>) };
}

function objectFields(obj: Record<string, unknown>): Array<{ name: string; type: TypeNode; optional: boolean }> {
  return Object.entries(obj).map(([name, v]) => ({ name, type: nodeFromValue(v), optional: false }));
}

/** 两个类型节点是否等价：基元按 kind（number 还比档位）；数组比元素；对象不在此判定——
 *  对象样本一律走「合并」，不互判相同（旧实现把任意两个对象判为相同，导致异构元素的字段被丢弃） */
type Obj = Extract<TypeNode, { kind: "object" }>;

function sameNode(a: TypeNode, b: TypeNode): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "number" && b.kind === "number") return a.sub === b.sub;
  if (a.kind === "array" && b.kind === "array") {
    if (!a.element || !b.element) return a.element === b.element;
    return sameNode(a.element, b.element);
  }
  return a.kind !== "object" && a.kind !== "union";
}

/** number 档位取较宽者：int ⊂ long ⊂ double */
function widerSub(a: NumSub, b: NumSub): NumSub {
  const rank: Record<NumSub, number> = { int: 0, long: 1, double: 2 };
  return rank[a] >= rank[b] ? a : b;
}

/** 把两个「同类型」的节点合并为一个（调用方已确认 kind 相同或均为 number） */
function mergeSame(a: TypeNode, b: TypeNode): TypeNode {
  if (a.kind === "number" && b.kind === "number") return { kind: "number", sub: widerSub(a.sub, b.sub) };
  if (a.kind === "array" && b.kind === "array") {
    if (!a.element) return b; // [] 与 [T] 合并 → [T]
    if (!b.element) return a;
    return { kind: "array", element: mergeNodes(a.element, b.element) };
  }
  return a; // 等价基元，取其一
}

/** 数组元素合并（根数组与字段内数组同一条路径）：
 *  - 全部为对象且不含 null → 字段并集（缺席字段 optional；同名字段类型不同 → 递归合并）
 *  - 否则 → union：对象样本先合并为一个对象，再与其他类型联合；null 作为 union 成员
 *  - 空数组 → null（元素未知） */
function mergeElements(items: unknown[]): TypeNode | null {
  if (items.length === 0) return null;
  return mergeNodes(...items.map(nodeFromValue));
}

/** 任意个节点的合并。两个等价基元 → 其一；两个对象 → 字段并集；其余 → union */
function mergeNodes(...nodes: TypeNode[]): TypeNode | null {
  const present = nodes.filter((n): n is TypeNode => n !== null);
  if (present.length === 0) return null;
  if (present.length === 1) return present[0];

  const objects = present.filter((n) => n.kind === "object");
  const rest = present.filter((n) => n.kind !== "object");

  // 全部为对象（且不含 null）→ 字段并集
  if (rest.length === 0) return mergeObjects(objects as Obj[]);
  // 没有对象、其余全是 null（如 [null, null]）→ null
  if (objects.length === 0 && rest.every((n) => n.kind === "null")) return { kind: "null" };

  // union 成员：对象样本先合并为一个，放回首个对象样本出现的位置（保持首现序），再与其他成员联合；null 记为成员
  const mergedObject = mergeObjects(objects as Obj[]);
  const candidates: TypeNode[] = [];
  let placed = false;
  for (const n of present) {
    if (n.kind === "object") {
      if (!placed) {
        candidates.push(mergedObject);
        placed = true;
      }
    } else candidates.push(n);
  }
  const members: TypeNode[] = [];
  for (const cur of candidates) {
    const idx = members.findIndex((m) => sameNode(m, cur));
    if (idx >= 0) members[idx] = mergeSame(members[idx], cur); // 等价成员合并为较宽者（int + long → long）
    else members.push(cur);
  }
  // 等价成员合并后只剩一个（如 [1, 2, 3] 或 [null, null]）→ 不包 union
  return members.length === 1 ? members[0] : { kind: "union", members };
}

/** 字段并集：同名字段的多个样本类型合并；未出现在全部对象中的字段为 optional */
function mergeObjects(objs: Extract<TypeNode, { kind: "object" }>[]): Extract<TypeNode, { kind: "object" }> {
  const samples = new Map<string, TypeNode[]>();
  const presence = new Map<string, number>();
  for (const o of objs) {
    for (const f of o.fields) {
      samples.set(f.name, [...(samples.get(f.name) ?? []), f.type]);
      presence.set(f.name, (presence.get(f.name) ?? 0) + 1);
    }
  }
  const fields = [...samples.entries()].map(([name, types]) => ({
    name,
    type: mergeNodes(...types) as TypeNode,
    optional: presence.get(name)! < objs.length,
  }));
  return { kind: "object", name: "", fields };
}

/** PascalCase 派生：user-profile → UserProfile；非法字符切词后拼装 */
function pascalOf(key: string): string {
  const words = key.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Field";
}

export interface TypeTree {
  root: TypeNode;
  /** 全部命名类型（含根）。顺序：根在最前，其后为同级字段的逆序、深度优先——
   *  占名按字段出现顺序进行，此处的逆序只描述声明输出顺序（界面行序与之一致） */
  named: Array<{ name: string; node: Extract<TypeNode, { kind: "object" }> }>;
}

/** 与 Java 常用类型同名的嵌套类型名会遮蔽 java.lang / java.util 中的类（如 List、String），
 *  致渲染出的 List<T> 等无法解析。名单写死 15 个，四语言统一处理（类型树与语言无关） */
const JAVA_COMMON_TYPES = new Set([
  "List", "Map", "Set",
  "String", "Object", "Number", "Date",
  "Boolean", "Byte", "Short", "Integer", "Long", "Float", "Double", "Character",
]);

/** JSON → 类型树。
 *  推断：数组元素合并对根数组与字段内数组走同一条路径（mergeElements）；根数组的元素为对象与 null
 *  时忽略 null、提升为根。
 *  命名：根最先占 Root；嵌套对象按全路径 PascalCase 派生（user.profile → UserProfile），数组元素加
 *  Element 后缀（只对元素本身加一次，其子路径不带）；后到者追加序号，派生名也登记占位；与 Java
 *  常用类型同名时加所属类型名前缀。 */
export function buildTypeTree(json: string): TypeTree | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (value === null || typeof value !== "object") return null;

  const used = new Set<string>();
  const named: TypeTree["named"] = [];

  /** 占名：基名未被占则直接用；否则追加序号（从 2 起），派生名本身也登记为已占 */
  const claimName = (base: string): string => {
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let n = 2;
    while (used.has(`${base}${n}`)) n++;
    const name = `${base}${n}`;
    used.add(name);
    return name;
  };

  /** 为对象及其全部嵌套对象命名。
   *  pathBase  子字段的路径基名（不含 Element 后缀，但保留派生序号）
   *  asElement 当前对象是否为数组元素
   *  isRoot    当前对象是否为根（Root）
   *  ownerBase 所属类型的最终名。只在根对象的直接子字段命中 Java 名单时真正生效——那时子字段的基名是裸的
   *            （如 "List"），须由它补出 "Root"；更深的层级基名已自带父路径（"AList"），不会命中名单 */
  const decorate = (node: TypeNode, pathBase: string, asElement: boolean, isRoot: boolean, ownerBase: string): void => {
    if (node.kind === "object") {
      // 先给自己占名（拿到最终名），再传给子字段作「所属类型名」
      if (isRoot) {
        node.name = "Root"; // 根在入口已 claimName，此处直接使用
      } else {
        let base = pathBase === "" ? "RootElement" : pathBase + (asElement ? "Element" : "");
        if (JAVA_COMMON_TYPES.has(base)) base = pascalOf(ownerBase || "Root") + base;
        node.name = claimName(base);
      }
      // 子字段的路径基名：数组元素的 Element 不带入子路径；根数组别名下的 RootElement 是例外
      // （Root 在此不存在，子路径须保留 RootElement，如 RootElementList）
      const childBase = isRoot ? "" : pathBase === "" ? node.name : asElement ? node.name.replace(/Element(\d+)?$/, "$1") : node.name;
      for (const f of node.fields) {
        const next = childBase + pascalOf(f.name);
        if (f.type.kind === "object") decorate(f.type, next, false, false, node.name);
        else if (f.type.kind === "array") decorate(f.type, next, true, false, node.name);
        else if (f.type.kind === "union") decorate(f.type, next, false, false, node.name);
      }
      named.unshift({ name: node.name, node }); // unshift 放在遍历之后：同级字段逆序、根排最前
      return;
    }
    if (node.kind === "array") {
      if (node.element) decorate(node.element, pathBase, true, false, ownerBase);
      return;
    }
    if (node.kind === "union") for (const m of node.members) decorate(m, pathBase, asElement, false, ownerBase);
  };

  let root: TypeNode;

  // 根最先占名：任何子对象命名之前先占 Root，字段 root 的对象不会再抢走它
  used.add("Root");

  if (Array.isArray(value)) {
    const element = mergeElements(value);
    root = { kind: "array", element };
    if (element?.kind === "object") {
      // 对象数组 → 提升为根
      root = element;
      decorate(element, "", false, true, "");
    } else if (element?.kind === "union") {
      const nonNull = element.members.filter((m) => m.kind !== "null");
      if (nonNull.length === 1 && nonNull[0].kind === "object") {
        // 根数组例外：对象 + null → 忽略 null，提升为根
        root = nonNull[0];
        decorate(nonNull[0], "", false, true, "");
      } else {
        decorate(element, "", true, false, ""); // 别名：其中的对象命名为 RootElement
      }
    } else if (element) {
      decorate(element, "", true, false, "");
    }
  } else {
    root = nodeFromValue(value);
    decorate(root, "", false, true, "");
  }

  return { root, named };
}

// ---------- 四语言渲染器（纯映射，无私有逻辑；规则表唯一权威） ----------

export type TargetLang = "typescript" | "java" | "go" | "python";

type ObjNode = Extract<TypeNode, { kind: "object" }>;

/** 键清洗：TS / Java。键已是合法标识符（不含分隔符）时保留原样——用户键的大小写不被改写 */
function camelKey(key: string): string {
  if (/^[A-Za-z$][A-Za-z0-9$]*$/.test(key)) return key;
  const words = key.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!words.length) return "field";
  return words.map((w, i) => (i === 0 ? w[0].toLowerCase() + w.slice(1) : w[0].toUpperCase() + w.slice(1))).join("");
}
function pascalKey(key: string): string {
  return pascalOf(key);
}
/** 键清洗：Python（snake_case）。不改大小写——关键字判定大小写敏感（Class 不是关键字，True 是） */
function snakeKey(key: string): string {
  const s = key.replace(/[^A-Za-z0-9]+/g, "_");
  return s || "field";
}

/** 保留字表。Python：keyword.kwlist（3.13）；Java：硬关键字（JLS §3.9，含 true / false / null 与 _，
 *  不含 var / record / yield 等上下文关键字）。Go 关键字全小写、字段名 PascalCase 化后不命中；TS 接口成员名不受限——二者为空操作 */
const PY_KEYWORDS = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
  "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
]);
const JAVA_KEYWORDS = new Set([
  "abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const", "continue",
  "default", "do", "double", "else", "enum", "extends", "final", "finally", "float", "for", "goto", "if",
  "implements", "import", "instanceof", "int", "interface", "long", "native", "new", "package", "private",
  "protected", "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this",
  "throw", "throws", "transient", "try", "void", "volatile", "while", "_", "true", "false", "null",
]);

/** 数字开头加 the：123-name → the_123_name / the123Name */
function fixDigitStart(name: string, lang: TargetLang): string {
  if (!/^[0-9]/.test(name)) return name;
  if (lang === "python") return `the_${name}`;
  if (lang === "go") return `The${name}`;
  return `the${name}`;
}

/** 由类型名得到字段名前缀的形态：Python snake_case（全小写）、Go PascalCase、TS / Java camelCase */
function ownerPrefix(typeName: string, lang: TargetLang): string {
  const words = typeName.split(/(?=[A-Z])/).filter(Boolean);
  if (lang === "python") return words.map((w) => w.toLowerCase()).join("_");
  if (lang === "go") return typeName;
  return words.map((w, i) => (i === 0 ? w[0].toLowerCase() + w.slice(1) : w)).join("");
}

/** 对象的字段名（按语言清洗 + the 前缀 + 保留字前缀 + 撞名前缀），同一对象内唯一。
 *  保留字或撞名时后到者加所属类型名前缀；保留字改名时原键先按该语言惯例清洗再拼前缀；仍撞名则反复追加 */
function fieldNames(node: ObjNode, lang: TargetLang, typeName: string): string[] {
  const prefix = ownerPrefix(typeName, lang);
  const join = (n: string): string => (lang === "python" ? `${prefix}_${n}` : lang === "go" ? `${prefix}${n}` : `${prefix}${n[0].toUpperCase()}${n.slice(1)}`);
  const keywords = lang === "python" ? PY_KEYWORDS : lang === "java" ? JAVA_KEYWORDS : null;
  const base = node.fields.map((f) => {
    let n = lang === "go" ? pascalKey(f.name) : lang === "python" ? snakeKey(f.name) : camelKey(f.name);
    n = fixDigitStart(n, lang);
    // 保留字：按清洗后的名字判定（大小写敏感）；命中后原键先按该语言惯例清洗再拼前缀（True → root_true）
    if (keywords?.has(n)) n = join(lang === "python" ? n.toLowerCase() : n);
    return n;
  });
  const seen = new Set<string>();
  return base.map((n) => {
    let cand = n;
    for (let k = 0; seen.has(cand) && k < 50; k++) cand = join(cand);
    seen.add(cand);
    return cand;
  });
}

/** Go：encoding/json 无法用 tag 映射的键。依据标准库 isValidTag / parseTag：
 *  为空（tag 无效）；含逗号（parseTag 先按逗号切分，tag 名被截断）；
 *  含引号、反斜杠等不在白名单内的字符（isValidTag 拒绝）。
 *  "-" 不在其列——tag 写 "-," 即可映射，由 goTag 单独处理 */
function goUnmappableKey(key: string): boolean {
  if (key === "" || key === "-") return key === "";
  // isValidTag 白名单：字母、数字，及 !#$%&()*+-./:;<=>?@[]^_{|}~ 与空格
  return /[^\p{L}\p{N}!#$%&()*+\-./:;<=>?@\[\]^_{|}~ ]/u.test(key);
}

const INT_LIMIT = 2147483648; // 2^31（绝对值上限，精确区间 [-2^31, 2^31-1]）
const LONG_LIMIT = 9223372036854775808; // 2^63

interface RenderCtx {
  lang: TargetLang;
  typeName: (node: ObjNode) => string;
  pendingOverflow: boolean; // 渲染中出现过超 long 数值 → 该字段渲染 string（数值在树外信息，用字段级判断）
}

/** 单节点 → 类型字符串（无数组包装；数组在各渲染器字段层处理） */
function primType(node: TypeNode, ctx: RenderCtx): string {
  const L = ctx.lang;
  if (node.kind === "string") return L === "java" ? "String" : L === "python" ? "str" : "string";
  if (node.kind === "boolean") return L === "java" ? "Boolean" : L === "typescript" ? "boolean" : "bool";
  if (node.kind === "null") {
    // null 节点单独出现 = 无参照 → unknown；在 union 中由 unionType 特殊处理
    return L === "java" ? "Object" : L === "go" ? "interface{}" : L === "python" ? "Any" : "unknown";
  }
  if (node.kind === "number") {
    if (L === "typescript") return "number"; // 语言内等价合并
    if (L === "java") return node.sub === "int" ? "Integer" : node.sub === "long" ? "Long" : "Double";
    if (L === "go") return node.sub === "int" ? "int" : node.sub === "long" ? "int64" : "float64";
    return node.sub === "double" ? "float" : "int";
  }
  if (node.kind === "object") return ctx.typeName(node);
  if (node.kind === "union") return unionType(node, ctx);
  return "UNKNOWN";
}

/** union 成员 → 类型字符串（成员可能是数组，故不直接用 primType） */
function memberType(node: TypeNode, ctx: RenderCtx): string {
  if (node.kind === "array") return arrayType(node.element, ctx);
  return primType(node, ctx);
}

/** union：null 成员 → T | null（TS/Python）/ 引用类型天然可空（Java）/ Go 按分级规则。
 *  等价成员合并后只剩一个 → 直接返回该成员（不再包成 union） */
function unionType(node: Extract<TypeNode, { kind: "union" }>, ctx: RenderCtx): string {
  const L = ctx.lang;
  const nonNull = node.members.filter((m) => m.kind !== "null");
  const hasNull = node.members.length > nonNull.length;
  // 语言内等价合并（如 TS 的 int / long / double 均为 number）
  const parts = nonNull.map((m) => memberType(m, ctx)).filter((p, i, arr) => arr.indexOf(p) === i);
  if (L === "java") return parts.length === 1 ? parts[0] : "Object"; // 引用类型天然可空，含 null 不加标记
  if (L === "go") return parts.length === 1 ? parts[0] : "interface{}"; // 含 null 时由 Go 字段层取指针
  if (L === "python") {
    const py = parts.length === 1 ? parts[0] : `Union[${parts.join(", ")}]`;
    return hasNull ? `Optional[${py}]` : py;
  }
  return hasNull ? [...parts, "null"].join(" | ") : parts.join(" | ");
}

/** 数组节点 → 类型字符串。TS 中元素为 union 时加括号（(string | number)[]）；元素为数组时递归（[[1,2]] → number[][]） */
function arrayType(element: TypeNode | null, ctx: RenderCtx, itemWrap?: (t: string) => string): string {
  let inner: string;
  if (!element) {
    inner = ctx.lang === "java" ? "Object" : ctx.lang === "go" ? "interface{}" : ctx.lang === "python" ? "Any" : "unknown";
  } else if (element.kind === "object") inner = ctx.typeName(element);
  else if (element.kind === "array") inner = arrayType(element.element, ctx);
  else if (element.kind === "union") {
    const nonNull = element.members.filter((m) => m.kind !== "null");
    const hasNull = element.members.length > nonNull.length;
    // Go：元素为「对象 + null」→ 指针切片 []*T（切片 nil 即 null，数组本身不取指针）
    if (ctx.lang === "go" && hasNull && nonNull.length === 1 && nonNull[0].kind !== "array") {
      inner = `*${memberType(nonNull[0], ctx)}`;
    } else {
      inner = unionType(element, ctx);
      if (ctx.lang === "typescript") inner = `(${inner})`;
    }
  } else inner = primType(element, ctx);
  if (itemWrap) inner = itemWrap(inner);
  return wrapArray(inner, ctx);
}

function wrapArray(inner: string, ctx: RenderCtx): string {
  const L = ctx.lang;
  if (L === "typescript") return `${inner}[]`;
  if (L === "java") return `List<${inner}>`;
  if (L === "go") return `[]${inner}`;
  return `List[${inner}]`;
}

/** 字段值节点 → 类型字符串（完整，含数组） */
function valueType(node: TypeNode, ctx: RenderCtx): string {
  if (node.kind === "array") return arrayType(node.element, ctx);
  return primType(node, ctx);
}

// ---------- TypeScript 渲染 ----------

function renderTs(tree: TypeTree): string {
  const ctx: RenderCtx = { lang: "typescript", typeName: (n) => n.name, pendingOverflow: false };
  const blocks: string[] = [];
  if (tree.root.kind === "array") blocks.push(`type Root = ${arrayType(tree.root.element, ctx)};`);
  for (const { name, node } of tree.named) {
    const names = fieldNames(node, "typescript", name);
    const lines = node.fields.map((f, i) => `  ${names[i]}${f.optional ? "?" : ""}: ${valueType(f.type, ctx)};`);
    blocks.push(`interface ${name} {\n${lines.join("\n")}\n}`);
  }
  return blocks.join("\n\n");
}

// ---------- Java 渲染 ----------

function renderJava(tree: TypeTree): string {
  const ctx: RenderCtx = { lang: "java", typeName: (n) => n.name, pendingOverflow: false };
  if (tree.root.kind === "array") {
    // Java 根数组显式例外：List<T> 字面类型行（无 class 声明，粘贴用作字段类型注解）
    return arrayType(tree.root.element, ctx);
  }
  // 嵌套对象渲染为 static class，内联在父类体内（先字段后嵌套声明）
  const emit = (entry: { name: string; node: ObjNode }, indent: string): string => {
    const names = fieldNames(entry.node, "java", entry.name);
    const fieldLines = entry.node.fields.map((f, i) => `${indent}    private ${valueType(f.type, ctx)} ${names[i]};`);
    const nested: string[] = [];
    // 收集字段值里引用的全部对象类型——沿任意深度的数组与 union 一路向下（二维数组的元素也是数组）
    const collected = new Map<string, ObjNode>();
    const collect = (node: TypeNode): void => {
      if (node.kind === "object") collected.set(node.name, node);
      else if (node.kind === "array") { if (node.element) collect(node.element); }
      else if (node.kind === "union") node.members.forEach(collect);
    };
    entry.node.fields.forEach((f) => collect(f.type));
    for (const child of collected.values()) {
      nested.push(emit({ name: child.name, node: child }, `${indent}    `));
    }
    const parts = [`${indent}public ${indent ? "static " : ""}class ${entry.name} {`, ...fieldLines, ...nested, `${indent}}`];
    return parts.join("\n");
  };
  return emit(tree.named[0], "");
}

// ---------- Go 渲染 ----------

/** Go 字段类型：union 含 null 且非 null 成员唯一 → 指针 *T（数组成员不取指针，切片 nil 即 null）；
 *  optional 字段 → 指针；其余按 primType */
function goValueType(node: TypeNode, optional: boolean, ctx: RenderCtx): string {
  if (node.kind === "array") return arrayType(node.element, ctx);
  if (node.kind === "union") {
    const nonNull = node.members.filter((m) => m.kind !== "null");
    const hasNull = node.members.length > nonNull.length;
    if (hasNull && nonNull.length === 1) {
      const m = nonNull[0];
      return m.kind === "array" ? arrayType(m.element, ctx) : `*${primType(m, ctx)}`;
    }
    return unionType(node, ctx);
  }
  return optional ? `*${primType(node, ctx)}` : primType(node, ctx);
}

/** Go struct tag：可空字段（union 含 null）不带 omitempty——显式 null 优先，否则 {"a":null} 序列化会丢字段；
 *  "-" 键的 tag 须写成 "-,"（裸 "-" 是 encoding/json 的「跳过此字段」标记） */
function goTag(key: string, optional: boolean, nullable: boolean): string {
  if (key === "-") return `json:"-,"`;
  return `json:"${key}${optional && !nullable ? ",omitempty" : ""}"`;
}

function renderGo(tree: TypeTree): string {
  const ctx: RenderCtx = { lang: "go", typeName: (n) => n.name, pendingOverflow: false };
  const blocks: string[] = [];
  if (tree.root.kind === "array") blocks.push(`type Root = ${arrayType(tree.root.element, ctx)}`);
  // 告警：汇总当前树内全部类型的坏键（按 JSON 出现顺序，不去重）
  const badKeys: string[] = [];
  for (const { node } of [...tree.named].reverse()) {
    for (const f of node.fields) if (goUnmappableKey(f.name)) badKeys.push(f.name);
  }
  for (const { name, node } of tree.named) {
    const names = fieldNames(node, "go", name);
    const lines = node.fields.map((f, i) => {
      const nullable = f.type.kind === "union" && f.type.members.some((m) => m.kind === "null");
      return `	${names[i]} ${goValueType(f.type, f.optional, ctx)} \`${goTag(f.name, f.optional, nullable)}\``;
    });
    blocks.push(`type ${name} struct {\n${lines.join("\n")}\n}`);
  }
  if (badKeys.length) {
    blocks.unshift(`// warning: key(s) [${badKeys.map((k) => JSON.stringify(k)).join(", ")}] cannot be mapped by encoding/json; consider a map`);
  }
  return blocks.join("\n\n");
}

// ---------- Python 渲染 ----------

function renderPython(tree: TypeTree): string {
  const ctx: RenderCtx = { lang: "python", typeName: (n) => n.name, pendingOverflow: false };
  // 收集代码体中实际用到的 typing 名字（而非按节点种类预判）
  const used = new Set<string>();
  const body = (node: TypeNode): string => {
    if (node.kind === "array") {
      used.add("List");
      if (!node.element) {
        used.add("Any");
        return "List[Any]";
      }
      return `List[${body(node.element)}]`;
    }
    if (node.kind === "union") {
      const nonNull = node.members.filter((m) => m.kind !== "null");
      const hasNull = node.members.length > nonNull.length;
      const parts = nonNull.map(body);
      let py: string;
      if (parts.length === 1) py = parts[0];
      else {
        used.add("Union");
        py = `Union[${parts.join(", ")}]`;
      }
      if (!hasNull) return py;
      used.add("Optional");
      return `Optional[${py}]`;
    }
    if (node.kind === "null") {
      used.add("Any");
      return "Any";
    }
    return primType(node, ctx);
  };

  // 类按依赖顺序定义：被引用的类先于引用者（Python 3.13 及更早版本不支持裸注解的前向引用）
  const byName = new Map(tree.named.map((n) => [n.name, n]));
  const visiting = new Set<string>();
  const ordered: TypeTree["named"] = [];
  const visit = (name: string): void => {
    if (visiting.has(name)) return;
    visiting.add(name);
    const entry = byName.get(name);
    if (!entry) return;
    const deps = new Set<string>();
    const collect = (node: TypeNode): void => {
      if (node.kind === "object") deps.add(node.name);
      else if (node.kind === "array") { if (node.element) collect(node.element); }
      else if (node.kind === "union") node.members.forEach(collect);
    };
    entry.node.fields.forEach((f) => collect(f.type));
    for (const d of deps) visit(d); // 先输出被引用的类
    ordered.push(entry);
  };
  // 从每个命名类型出发做 DFS（而非只从 named[0]）：根数组时 named 为空（`[]` / `[1,2]` / `[null]`
  // 等输入没有命名对象），此前 `tree.named[0].name` 直接抛错；且未被首个类型引用的独立类也须被访问到
  for (const entry of tree.named) visit(entry.name);

  // 先算出别名的类型（这一步会收集它用到的 typing 名字），但输出时放在类之后——别名引用的类须先定义
  const alias = tree.root.kind === "array" ? `Root = ${body(tree.root)}` : null;
  const blocks: string[] = [];
  for (const { name, node } of ordered) {
    const names = fieldNames(node, "python", name);
    const lines = node.fields.map((f, i) => `    ${names[i]}: ${body(f.type)}`);
    blocks.push(`@dataclass\nclass ${name}:\n${lines.length ? lines.join("\n") : "    pass"}`);
  }
  if (alias) blocks.push(alias);
  const typingImports = [...used].sort();
  // 没有类（如根为 `[]` / `[1,2]`）时不导入 dataclass——它没被用到
  const head = ordered.length
    ? `from dataclasses import dataclass${typingImports.length ? `\nfrom typing import ${typingImports.join(", ")}` : ""}`
    : typingImports.length
      ? `from typing import ${typingImports.join(", ")}`
      : "";
  return [head, ...blocks].filter(Boolean).join("\n\n");
}

/** 渲染入口：语言分发 */
export function renderTypes(tree: TypeTree, lang: TargetLang): string {
  switch (lang) {
    case "typescript": return renderTs(tree);
    case "java": return renderJava(tree);
    case "go": return renderGo(tree);
    case "python": return renderPython(tree);
  }
}
