import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PAYMOS_API_BASE_URL = "https://api.paymos.io";
export const PAYMOS_TIMESTAMP_HEADER = "X-Request-Timestamp";
export const PAYMOS_WEBHOOK_SIGNATURE_HEADER = "X-Webhook-Signature";
export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;
export const PAYMOS_USER_AGENT = "paymos-raycast/1.0.0";

/** Accepted stablecoins (4). XAUT is gold-backed and listed separately. */
export const PAYMOS_STABLECOINS = ["USDT", "USDC", "USD1", "DAI"] as const;

/** Accepted gold-backed asset (1). */
export const PAYMOS_GOLD_BACKED_ASSETS = ["XAUT"] as const;

/** All 5 accepted crypto assets (4 stablecoins + 1 gold-backed asset). */
export const PAYMOS_ACCEPTED_ASSETS = [...PAYMOS_STABLECOINS, ...PAYMOS_GOLD_BACKED_ASSETS] as const;

/** All 13 mainnet networks supported for incoming deposits. */
export const PAYMOS_DEPOSIT_NETWORKS = [
  "TRC20",
  "ERC20",
  "BEP20",
  "POLYGON",
  "ARBITRUM",
  "OPTIMISM",
  "BASE",
  "TON",
  "AVAX",
  "SOL",
  "NEAR",
  "PLASMA",
  "SUI",
] as const;

/** All 11 mainnet networks supported for withdrawals (NEAR and SUI are deposit-only). */
export const PAYMOS_WITHDRAWAL_NETWORKS = [
  "TRC20",
  "ERC20",
  "BEP20",
  "POLYGON",
  "ARBITRUM",
  "OPTIMISM",
  "BASE",
  "TON",
  "AVAX",
  "SOL",
  "PLASMA",
] as const;

/** Common fiat currencies available for invoice pricing (Paymos supports 45 fiat currencies). */
export const PAYMOS_COMMON_FIAT_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CHF",
  "CAD",
  "AUD",
  "JPY",
  "SGD",
  "AED",
  "TRY",
  "BRL",
  "MXN",
  "PLN",
  "INR",
] as const;

export const PAYMOS_INVOICE_STATUSES = [
  "awaiting_client",
  "awaiting_payment",
  "confirming",
  "underpaid_waiting",
  "paid",
  "paid_over",
  "underpaid",
  "expired",
  "cancelled",
] as const;

export type DepositNetworkCode = (typeof PAYMOS_DEPOSIT_NETWORKS)[number] | (string & {});
export type InvoiceStatus = (typeof PAYMOS_INVOICE_STATUSES)[number] | (string & {});

export interface InvoiceProduct {
  title: string;
  description?: string | null;
  quantity: number;
  unit_amount: string;
}

export interface InvoiceOrder {
  external_id: string;
  client_id?: string;
  amount: string;
  currency: string;
  network?: DepositNetworkCode;
  products?: InvoiceProduct[];
}

export interface InvoiceTransfer {
  tx_hash: string;
  amount: string;
  status: "confirming" | "confirmed" | (string & {});
  created_at: number;
  confirmed_at?: number;
  required_confirmations?: number;
  estimated_confirmation_at?: number;
  explorer_url?: string;
}

export interface InvoicePayment {
  currency: string;
  network: DepositNetworkCode;
  chain_id?: number;
  contract_address?: string;
  expected: string;
  address?: string;
  exchange_rate?: string;
  paid?: string;
  remaining?: string;
  fee?: string;
  net?: string;
  transfers?: InvoiceTransfer[];
}

export interface Invoice {
  invoice_id: string;
  project_id: string;
  status: InvoiceStatus;
  is_final: boolean;
  is_test: boolean;
  payment_url: string;
  order: InvoiceOrder;
  payment?: InvoicePayment;
  created_at: number;
  updated_at: number;
  expires_at?: number;
  completed_at?: number;
  paid_late_at?: number | null;
}

export interface InvoiceListItem {
  invoice_id: string;
  project_id: string;
  external_order_id: string;
  client_id?: string;
  status: InvoiceStatus;
  is_final: boolean;
  is_test: boolean;
  amount: string;
  currency: string;
  network?: DepositNetworkCode;
  created_at: number;
  expires_at?: number;
  completed_at?: number;
  paid_late_at?: number | null;
}

export interface InvoiceListPage {
  items: InvoiceListItem[];
  next_cursor: string | null;
}

export interface CreateInvoiceInput {
  project_id: string;
  amount: string;
  currency: string;
  external_order_id: string;
  network?: DepositNetworkCode | null;
  customer_fee_percent?: number | null;
  client_id?: string | null;
  products?: InvoiceProduct[] | null;
}

export interface ListInvoicesParams {
  project_id?: string;
  limit?: number;
  cursor?: string;
  status?: InvoiceStatus[];
  external_order_id?: string;
  created_from?: number;
  created_to?: number;
}

export interface Balance {
  currency: string;
  available: string;
}

export interface ProblemErrorItem {
  code: string;
  field?: string | null;
  message: string;
}

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  field?: string | null;
  errors?: ProblemErrorItem[];
  trace_id?: string;
}

export interface KeyInfo {
  keyType: "payment" | "payout" | "unknown";
  environment: "sandbox" | "production" | "unknown";
}

export interface SignRequestInput {
  apiKey: string;
  apiSecret: string;
  timestamp: string | number;
  method: string;
  path: string;
  query?: string;
  body?: string | Uint8Array;
}

export interface SignedRequestResult {
  timestamp: string;
  bodyHash: string;
  stringToSign: string;
  signature: string;
  authorization: string;
}

export interface ParsedWebhookHeader {
  timestamp: number;
  signatures: string[];
}

export interface VerifyWebhookSignatureInput {
  secret: string;
  signatureHeader: string;
  rawBody: string | Buffer;
  nowSeconds?: number;
  toleranceSeconds?: number;
}

export type WebhookVerificationFailureReason =
  | "empty_secret"
  | "invalid_tolerance"
  | "invalid_timestamp"
  | "malformed_header"
  | "timestamp_skew"
  | "signature_mismatch";

export type WebhookVerificationResult =
  | {
      valid: true;
      timestamp: number;
      matchedSignature: string;
      matchedIndex: number;
      signatureCount: number;
      skewSeconds: number;
    }
  | {
      valid: false;
      reason: WebhookVerificationFailureReason;
      message: string;
      timestamp?: number;
      skewSeconds?: number;
    };

export interface RetryConfig {
  maxRetries?: number;
  baseDelayMs?: number;
}

export interface PaymosClientOptions {
  apiKey: string;
  apiSecret: string;
  baseUrl?: string;
  timeoutMs?: number;
  retry?: RetryConfig | false;
  fetch?: typeof globalThis.fetch;
  clock?: () => number;
}

export class PaymosError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PaymosError";
  }
}

export class PaymosConfigurationError extends PaymosError {
  constructor(message: string) {
    super(message);
    this.name = "PaymosConfigurationError";
  }
}

export class PaymosApiError extends PaymosError {
  readonly status: number;
  readonly code?: string;
  readonly detail?: string;
  readonly field?: string | null;
  readonly errors?: ProblemErrorItem[];
  readonly traceId?: string;
  readonly problem?: ProblemDetails;

  constructor(status: number, message: string, problem?: ProblemDetails) {
    super(message);
    this.name = "PaymosApiError";
    this.status = status;
    this.code = problem?.code;
    this.detail = problem?.detail;
    this.field = problem?.field;
    this.errors = problem?.errors;
    this.traceId = problem?.trace_id;
    this.problem = problem;
  }
}

export function rfc3986Encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function encodePathSegment(value: string): string {
  return rfc3986Encode(value);
}

export function buildQuery(
  params: Record<string, string | number | readonly (string | number)[] | null | undefined>,
): string {
  const parts: string[] = [];
  for (const key of Object.keys(params).sort()) {
    const raw = params[key];
    if (raw === undefined || raw === null) continue;
    const values = Array.isArray(raw) ? [...raw].map(String).sort() : [String(raw)];
    if (values.length === 0) {
      throw new TypeError(`Paymos query filter cannot be empty: ${key}`);
    }
    for (const value of values) {
      if (value === "") {
        throw new TypeError(`Invalid empty Paymos query filter value for: ${key}`);
      }
      parts.push(`${rfc3986Encode(key)}=${rfc3986Encode(value)}`);
    }
  }
  return parts.length === 0 ? "" : `?${parts.join("&")}`;
}

/**
 * Computes lowercase hex SHA-256 of the exact request body bytes.
 * Returns the empty string "" when the body is empty (never sha256("") = e3b0c442...).
 */
export function sha256BodyHash(body: string | Uint8Array = ""): string {
  if (typeof body === "string") {
    if (body.length === 0) return "";
    return createHash("sha256").update(body, "utf8").digest("hex");
  }
  if (body.byteLength === 0) return "";
  return createHash("sha256").update(body).digest("hex");
}

export function buildStringToSign(input: {
  timestamp: string | number;
  method: string;
  path: string;
  query?: string;
  body?: string | Uint8Array;
}): string {
  const bodyHash = sha256BodyHash(input.body ?? "");
  return `${input.timestamp}\n${input.method.toUpperCase()}\n${input.path}\n${input.query ?? ""}\n${bodyHash}`;
}

export function signCanonicalString(apiSecret: string, stringToSign: string): string {
  return createHmac("sha256", apiSecret).update(stringToSign, "utf8").digest("base64");
}

export function signRequest(input: SignRequestInput): SignedRequestResult {
  const timestamp = String(input.timestamp);
  const body = input.body ?? "";
  const query = input.query ?? "";
  const bodyHash = sha256BodyHash(body);
  const stringToSign = `${timestamp}\n${input.method.toUpperCase()}\n${input.path}\n${query}\n${bodyHash}`;
  const signature = signCanonicalString(input.apiSecret, stringToSign);
  return {
    timestamp,
    bodyHash,
    stringToSign,
    signature,
    authorization: `HMAC-SHA256 ${input.apiKey}:${signature}`,
  };
}

export function signWebhookPayload(secret: string, timestamp: number, rawBody: string | Buffer): string {
  if (typeof secret !== "string" || secret.trim() === "") {
    throw new TypeError("Webhook secret must be a non-empty string.");
  }
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new TypeError("Webhook timestamp must be a non-negative integer Unix timestamp.");
  }
  return createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");
}

export function buildWebhookSignatureHeader(input: {
  secret: string;
  timestamp: number;
  rawBody: string | Buffer;
  secondarySecret?: string;
}): string {
  const primary = signWebhookPayload(input.secret, input.timestamp, input.rawBody);
  const parts = [`t=${input.timestamp}`, `v1=${primary}`];
  if (input.secondarySecret !== undefined && input.secondarySecret.trim() !== "") {
    const secondary = signWebhookPayload(input.secondarySecret, input.timestamp, input.rawBody);
    parts.push(`v1=${secondary}`);
  }
  return parts.join(",");
}

export function parseWebhookSignatureHeader(header: string): ParsedWebhookHeader | null {
  if (typeof header !== "string" || header.trim() === "") return null;
  let timestamp: number | undefined;
  let timestampCount = 0;
  const signatures: string[] = [];

  for (const rawPart of header.split(",")) {
    const separator = rawPart.indexOf("=");
    if (separator < 1) continue;
    const key = rawPart.slice(0, separator).trim();
    const value = rawPart.slice(separator + 1).trim();
    if (key === "t") {
      if (!/^\d+$/.test(value)) return null;
      timestamp = Number(value);
      timestampCount += 1;
    } else if (key === "v1" && value !== "") {
      signatures.push(value);
    }
  }

  if (timestamp === undefined || timestampCount !== 1 || !Number.isSafeInteger(timestamp) || signatures.length === 0) {
    return null;
  }

  return { timestamp, signatures };
}

export function verifyWebhookSignature(input: VerifyWebhookSignatureInput): WebhookVerificationResult {
  const toleranceSeconds = input.toleranceSeconds ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS;
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (typeof input.secret !== "string" || input.secret.trim() === "") {
    return {
      valid: false,
      reason: "empty_secret",
      message: "Webhook signing secret is required.",
    };
  }
  if (!Number.isSafeInteger(toleranceSeconds) || toleranceSeconds < 0) {
    return {
      valid: false,
      reason: "invalid_tolerance",
      message: "Replay tolerance must be a non-negative integer number of seconds.",
    };
  }
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0) {
    return {
      valid: false,
      reason: "invalid_timestamp",
      message: "Reference Unix timestamp must be a non-negative integer.",
    };
  }

  const parsed = parseWebhookSignatureHeader(input.signatureHeader);
  if (!parsed) {
    return {
      valid: false,
      reason: "malformed_header",
      message: `Malformed ${PAYMOS_WEBHOOK_SIGNATURE_HEADER} header. Expected format: t=<unix>,v1=<64-hex>[,v1=<64-hex>].`,
    };
  }

  const skewSeconds = Math.abs(nowSeconds - parsed.timestamp);
  if (skewSeconds > toleranceSeconds) {
    return {
      valid: false,
      reason: "timestamp_skew",
      message: `Webhook timestamp skew (${skewSeconds}s) exceeds the ${toleranceSeconds}s replay window.`,
      timestamp: parsed.timestamp,
      skewSeconds,
    };
  }

  const expected = createHmac("sha256", input.secret).update(`${parsed.timestamp}.`).update(input.rawBody).digest();

  for (let index = 0; index < parsed.signatures.length; index += 1) {
    const signature = parsed.signatures[index];
    if (!/^[0-9a-fA-F]{64}$/.test(signature)) continue;
    const candidate = Buffer.from(signature, "hex");
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
      return {
        valid: true,
        timestamp: parsed.timestamp,
        matchedSignature: signature.toLowerCase(),
        matchedIndex: index,
        signatureCount: parsed.signatures.length,
        skewSeconds,
      };
    }
  }

  return {
    valid: false,
    reason: "signature_mismatch",
    message: "No v1 signature in the header matches the raw payload bytes for this secret.",
    timestamp: parsed.timestamp,
    skewSeconds,
  };
}

export function detectKeyInfo(apiKey: string): KeyInfo {
  const trimmed = apiKey.trim();
  if (trimmed.startsWith("pk_test_")) return { keyType: "payment", environment: "sandbox" };
  if (trimmed.startsWith("pk_live_")) return { keyType: "payment", environment: "production" };
  if (trimmed.startsWith("rk_test_")) return { keyType: "payout", environment: "sandbox" };
  if (trimmed.startsWith("rk_live_")) return { keyType: "payout", environment: "production" };
  return { keyType: "unknown", environment: "unknown" };
}

export function isValidDecimalAmount(value: string): boolean {
  const trimmed = value.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(trimmed)) return false;
  return /[1-9]/.test(trimmed);
}

export function isAcceptedCryptoAsset(currency: string): boolean {
  const normalized = currency.trim().toUpperCase();
  return (PAYMOS_ACCEPTED_ASSETS as readonly string[]).includes(normalized);
}

export function isCancellableInvoiceStatus(status: InvoiceStatus): boolean {
  return status === "awaiting_client";
}

export function generateExternalOrderId(nowMs = Date.now()): string {
  const suffix = randomBytes(4).toString("hex");
  return `raycast-${Math.floor(nowMs / 1000)}-${suffix}`;
}

export const MAX_UNIX_TIMESTAMP_SECONDS = 253_402_300_799; // 9999-12-31T23:59:59Z

export function formatUnixTimestampIso(timestampSeconds: number): string | null {
  if (!Number.isFinite(timestampSeconds) || timestampSeconds < 0 || timestampSeconds > MAX_UNIX_TIMESTAMP_SECONDS) {
    return null;
  }
  const date = new Date(timestampSeconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatUnixTimestamp(timestampSeconds: number): string {
  const iso = formatUnixTimestampIso(timestampSeconds);
  return iso ? `${timestampSeconds} (${iso})` : String(timestampSeconds);
}

export interface RequestCallOptions {
  signal?: AbortSignal;
}

export class PaymosClient {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly clock: () => number;

  constructor(options: PaymosClientOptions) {
    if (!options || typeof options !== "object") {
      throw new PaymosConfigurationError("PaymosClient options are required.");
    }
    this.apiKey = requireNonEmpty(options.apiKey, "apiKey");
    this.apiSecret = requireNonEmpty(options.apiSecret, "apiSecret");
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? PAYMOS_API_BASE_URL);
    this.timeoutMs = options.timeoutMs ?? 20_000;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs <= 0) {
      throw new PaymosConfigurationError("timeoutMs must be a positive integer.");
    }
    this.maxRetries = options.retry === false ? 0 : (options.retry?.maxRetries ?? 2);
    this.baseDelayMs = options.retry === false ? 0 : (options.retry?.baseDelayMs ?? 150);
    if (!Number.isSafeInteger(this.maxRetries) || this.maxRetries < 0) {
      throw new PaymosConfigurationError("retry.maxRetries must be a non-negative integer.");
    }
    if (!Number.isSafeInteger(this.baseDelayMs) || this.baseDelayMs < 0) {
      throw new PaymosConfigurationError("retry.baseDelayMs must be a non-negative integer.");
    }
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== "function") {
      throw new PaymosConfigurationError("A global Fetch implementation is required.");
    }
    this.fetchImpl = fetchImpl;
    this.clock = options.clock ?? Date.now;
  }

  async request<T>(
    method: string,
    path: string,
    options?: { body?: unknown; query?: string; signal?: AbortSignal },
  ): Promise<T> {
    const upperMethod = method.toUpperCase();
    const query = options?.query ?? "";
    const bodyText = options?.body === undefined ? "" : JSON.stringify(options.body);
    const externalSignal = options?.signal;
    const url = `${this.baseUrl}${path}${query}`;
    let attempt = 0;

    while (true) {
      if (externalSignal?.aborted) {
        throw createAbortError(externalSignal);
      }

      const timestamp = Math.floor(this.clock() / 1000).toString();
      const signed = signRequest({
        apiKey: this.apiKey,
        apiSecret: this.apiSecret,
        timestamp,
        method: upperMethod,
        path,
        query,
        body: bodyText,
      });

      const headers = new Headers({
        Authorization: signed.authorization,
        [PAYMOS_TIMESTAMP_HEADER]: signed.timestamp,
        Accept: "application/json",
        "User-Agent": PAYMOS_USER_AGENT,
      });
      if (bodyText !== "") {
        headers.set("Content-Type", "application/json");
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
      const onExternalAbort = () => controller.abort(externalSignal?.reason);
      externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
      let retryDelayMs: number | undefined;

      try {
        const init: RequestInit = {
          method: upperMethod,
          headers,
          signal: controller.signal,
        };
        if (bodyText !== "") {
          init.body = bodyText;
        }

        const response = await this.fetchImpl(url, init);
        if (externalSignal?.aborted) {
          await response.body?.cancel().catch(() => undefined);
          throw createAbortError(externalSignal);
        }

        if (shouldRetry(upperMethod, response.status) && attempt < this.maxRetries) {
          const retryAfter = parseRetryAfterMs(response.headers.get("retry-after"));
          await response.body?.cancel().catch(() => undefined);
          attempt += 1;
          retryDelayMs = Math.max(backoffMs(this.baseDelayMs, attempt), retryAfter ?? 0);
        } else {
          let responseText: string;
          try {
            responseText = await response.text();
          } catch (error) {
            if (externalSignal?.aborted) {
              throw createAbortError(externalSignal);
            }
            throw new PaymosError(`Paymos request failed while reading response: ${formatError(error)}`, {
              cause: error,
            });
          }

          if (!response.ok) {
            throw buildApiError(response.status, responseText);
          }

          if (responseText === "") {
            return {} as T;
          }

          try {
            return JSON.parse(responseText) as T;
          } catch (error) {
            throw new PaymosError("Paymos API returned invalid JSON.", { cause: error });
          }
        }
      } catch (error) {
        if (externalSignal?.aborted) {
          throw createAbortError(externalSignal);
        }
        if (error instanceof PaymosError) throw error;
        if (attempt >= this.maxRetries || !isIdempotentMethod(upperMethod)) {
          throw new PaymosError(`Paymos request failed: ${formatError(error)}`, { cause: error });
        }
        attempt += 1;
        retryDelayMs = backoffMs(this.baseDelayMs, attempt);
      } finally {
        clearTimeout(timeout);
        externalSignal?.removeEventListener("abort", onExternalAbort);
      }

      if (retryDelayMs !== undefined && retryDelayMs > 0) {
        await sleep(retryDelayMs, externalSignal);
      }
    }
  }

  createInvoice(input: CreateInvoiceInput): Promise<Invoice> {
    const projectId = requireNonEmpty(input.project_id, "project_id");
    const amount = requireNonEmpty(input.amount, "amount");
    if (!isValidDecimalAmount(amount)) {
      throw new TypeError("Invoice amount must be a positive decimal string (e.g. 25.00).");
    }
    const currency = requireNonEmpty(input.currency, "currency").toUpperCase();
    const externalOrderId = requireNonEmpty(input.external_order_id, "external_order_id");

    const payload: Record<string, unknown> = {
      project_id: projectId,
      amount,
      currency,
      external_order_id: externalOrderId,
    };

    if (input.network !== undefined && input.network !== null && input.network.trim() !== "") {
      payload.network = input.network.trim().toUpperCase();
    }
    if (input.customer_fee_percent !== undefined && input.customer_fee_percent !== null) {
      if (
        !Number.isInteger(input.customer_fee_percent) ||
        input.customer_fee_percent < 0 ||
        input.customer_fee_percent > 100
      ) {
        throw new TypeError("customer_fee_percent must be an integer between 0 and 100.");
      }
      payload.customer_fee_percent = input.customer_fee_percent;
    }
    if (input.client_id !== undefined && input.client_id !== null && input.client_id.trim() !== "") {
      payload.client_id = input.client_id.trim();
    }
    if (input.products !== undefined) {
      payload.products = input.products;
    }

    return this.request<Invoice>("POST", "/v1/invoices", { body: payload });
  }

  getInvoice(invoiceId: string, options?: RequestCallOptions): Promise<Invoice> {
    const id = requireNonEmpty(invoiceId, "invoice_id");
    return this.request<Invoice>("GET", `/v1/invoices/${encodePathSegment(id)}`, { signal: options?.signal });
  }

  listInvoices(params: ListInvoicesParams = {}, options?: RequestCallOptions): Promise<InvoiceListPage> {
    const query = buildQuery({
      project_id: params.project_id?.trim() || undefined,
      limit: params.limit,
      cursor: params.cursor,
      status: params.status && params.status.length > 0 ? params.status : undefined,
      external_order_id: params.external_order_id?.trim() || undefined,
      created_from: params.created_from,
      created_to: params.created_to,
    });
    return this.request<InvoiceListPage>("GET", "/v1/invoices", { query, signal: options?.signal });
  }

  cancelInvoice(invoiceId: string, reason = "Cancelled from Raycast"): Promise<Invoice> {
    const id = requireNonEmpty(invoiceId, "invoice_id");
    const trimmedReason = reason.trim();
    if (trimmedReason.length === 0 || trimmedReason.length > 500) {
      throw new TypeError("Cancellation reason must contain 1 to 500 characters.");
    }
    return this.request<Invoice>("POST", `/v1/invoices/${encodePathSegment(id)}/cancel`, {
      body: { reason: trimmedReason },
    });
  }

  getBalances(): Promise<Balance[]> {
    return this.request<Balance[]>("GET", "/v1/balances");
  }
}

function requireNonEmpty(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new PaymosConfigurationError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function normalizeBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new PaymosConfigurationError("baseUrl must be a valid URL.");
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    throw new PaymosConfigurationError("baseUrl must use HTTPS (HTTP is allowed only for loopback tests).");
  }
  return rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
}

function isIdempotentMethod(method: string): boolean {
  return method === "GET" || method === "HEAD" || method === "OPTIONS";
}

function shouldRetry(method: string, status: number): boolean {
  return status === 429 || (status >= 500 && isIdempotentMethod(method));
}

function backoffMs(baseDelayMs: number, attempt: number): number {
  return baseDelayMs * 2 ** Math.max(0, attempt - 1);
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  if (/^\d+$/.test(headerValue)) return Number(headerValue) * 1000;
  const parsedDate = Date.parse(headerValue);
  return Number.isNaN(parsedDate) ? null : Math.max(0, parsedDate - Date.now());
}

function buildApiError(status: number, rawBody: string): PaymosApiError {
  if (rawBody.trim() !== "") {
    try {
      const problem = JSON.parse(rawBody) as ProblemDetails;
      if (problem && typeof problem === "object") {
        const validationSummary =
          Array.isArray(problem.errors) && problem.errors.length > 0
            ? problem.errors.map((item) => (item.field ? `${item.field}: ${item.message}` : item.message)).join("; ")
            : "";
        const baseMessage = problem.detail || problem.title || `Paymos API error (HTTP ${status})`;
        const fullMessage = validationSummary ? `${baseMessage} (${validationSummary})` : baseMessage;
        return new PaymosApiError(status, fullMessage, problem);
      }
    } catch {
      // Fall back to generic message when body is non-JSON.
    }
  }
  return new PaymosApiError(status, `Paymos API returned HTTP ${status}.`);
}

function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error && reason.name === "AbortError") {
    return reason;
  }
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
