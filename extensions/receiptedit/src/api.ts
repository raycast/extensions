import { randomUUID } from "node:crypto";
import * as net from "node:net";

// Node gives each server address only 250 ms to connect. Users far from the server need longer,
// or every request ends in "fetch failed". Allow 1 second per address where Node supports it.
try {
  if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === "function") {
    net.setDefaultAutoSelectFamilyAttemptTimeout(1000);
  }
} catch {
  // Older Node: keep its default.
}

export const BASE_URL = "https://receiptedit.com";
export const KEY_URL = "https://receiptedit.com/account/developer";
export const DOCS_URL = "https://receiptedit.com/developers";
export const ATTRIBUTION = "Data by ReceiptEdit (https://receiptedit.com)";

export class ApiError extends Error {
  status: number;
  code: string;
  field?: string;
  details?: EInvoiceIssue[];

  constructor(message: string, status: number, code: string, field?: string, details?: EInvoiceIssue[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

export interface StateSummary {
  name: string;
  code: string;
  slug: string;
  state_sales_tax_pct: number;
  avg_combined_sales_tax_pct: number;
  rate_label?: string;
  official_source?: string;
}

export interface SalesTaxIndex {
  states: StateSummary[];
  rates_as_of?: string;
  attribution?: string;
}

export interface SalesTaxState {
  state: string;
  state_code: string;
  slug: string;
  nickname?: string;
  state_sales_tax_pct: number;
  avg_combined_sales_tax_pct: number;
  rate_label?: string;
  rate_note?: string;
  rates_as_of?: string;
  average_rate_note?: string;
  grocery_tax_status?: string;
  grocery_tax_note?: string;
  lodging_tax_note?: string;
  official_source?: string;
  source?: string;
  top_cities?: string[];
  attribution?: string;
}

export interface ZipRate {
  combined_rate_pct: number;
  state_rate_pct?: number;
  county_rate_pct?: number | null;
  city_rate_pct?: number | null;
  special_rate_pct?: number | null;
  local_rate_pct?: number;
  jurisdiction?: string;
  share?: number | null;
  land_share?: number;
}

export interface ZipSalesTax {
  zip: string;
  state: string;
  state_code: string;
  rate_pct: number;
  zip5_rate_pct?: number | null;
  rates: ZipRate[];
  mixed?: boolean;
  local_taxes_included?: boolean;
  accuracy?: string;
  accuracy_note?: string;
  avg_combined_sales_tax_pct?: number;
  rates_as_of?: string;
  note?: string;
  sources?: string[];
  attribution?: string;
}

export interface EInvoiceIssue {
  rule?: string;
  message?: string;
  location?: string;
  source?: string;
}

export interface EInvoiceReport {
  valid: boolean;
  format?: string;
  syntax?: string | null;
  document?: string | null;
  customization_id?: string | null;
  from_pdf?: boolean;
  attachment?: string | null;
  checks?: { check: string; passed: boolean; errors: number; warnings: number }[];
  errors?: EInvoiceIssue[];
  warnings?: EInvoiceIssue[];
  rules?: string;
}

export interface DocumentFile {
  data: Buffer;
  contentType: string;
  fileName?: string;
  documentId?: string;
  total?: string;
  remainingMonth?: number;
}

const RETRYABLE = new Set(["503:BUSY", "429:RATE_LIMITED", "409:IDEMPOTENCY_IN_PROGRESS"]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function toError(response: Response): Promise<ApiError> {
  const text = await response.text().catch(() => "");
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  let code = `HTTP_${response.status}`;
  let message = `Request failed with HTTP ${response.status}`;
  let field: string | undefined;
  let details: EInvoiceIssue[] | undefined;
  if (body && typeof body === "object") {
    const error = (body as { error?: unknown; message?: string }).error;
    if (error && typeof error === "object") {
      const e = error as { code?: string; message?: string; field?: string; details?: EInvoiceIssue[] };
      code = e.code || code;
      message = e.message || message;
      field = e.field;
      details = Array.isArray(e.details) ? e.details : undefined;
    } else if (typeof error === "string") {
      // Sales tax 404s answer { error: "zip_not_found", message }.
      code = error.toUpperCase();
      message = (body as { message?: string }).message || message;
    }
  }
  return new ApiError(message, response.status, code, field, details);
}

async function request(path: string, init: RequestInit = {}, maxRetries = 2): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`${BASE_URL}${path}`, init);
    if (response.ok) return response;
    const error = await toError(response);
    const retryAfter = Number(response.headers.get("retry-after") || "1");
    const wait = Number.isFinite(retryAfter) ? retryAfter : 1;
    if (attempt < maxRetries && RETRYABLE.has(`${error.status}:${error.code}`) && wait <= 30) {
      await sleep(wait * 1000);
      continue;
    }
    throw error;
  }
}

async function getJson<T>(path: string): Promise<T> {
  const response = await request(path, { headers: { Accept: "application/json" } });
  return (await response.json()) as T;
}

export function zipPath(zip: string): string {
  const value = zip.trim();
  if (!/^\d{5}(-?\d{4})?$/.test(value)) {
    throw new ApiError("Enter a 5-digit US ZIP code, like 98101 or 98101-2034.", 400, "INVALID_INPUT", "zip");
  }
  return `/api/v1/sales-tax/zip/${encodeURIComponent(value)}`;
}

export function getZipSalesTax(zip: string): Promise<ZipSalesTax> {
  return getJson<ZipSalesTax>(zipPath(zip));
}

export function listStates(): Promise<SalesTaxIndex> {
  return getJson<SalesTaxIndex>("/api/v1/sales-tax");
}

export function getState(slug: string): Promise<SalesTaxState> {
  return getJson<SalesTaxState>(`/api/v1/sales-tax/${encodeURIComponent(slug)}`);
}

export async function validateEInvoice(data: Buffer, isPdf: boolean): Promise<EInvoiceReport> {
  const response = await request(
    "/api/v1/einvoices/validate",
    {
      method: "POST",
      headers: { "Content-Type": isPdf ? "application/pdf" : "application/xml", Accept: "application/json" },
      body: new Uint8Array(data),
    },
    1,
  );
  return (await response.json()) as EInvoiceReport;
}

export async function createInvoice(apiKey: string, body: Record<string, unknown>): Promise<DocumentFile> {
  // One Idempotency-Key for every attempt, so a retry never makes a second document.
  const idempotencyKey = randomUUID();
  const response = await request("/api/v1/invoices", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/pdf, application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ ...body, format: "pdf", output: "file" }),
  });
  const disposition = response.headers.get("content-disposition") || "";
  const match = /filename="([^"]+)"/.exec(disposition);
  const remaining = response.headers.get("x-ratelimit-remaining-month");
  return {
    data: Buffer.from(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") || "application/pdf",
    fileName: match ? match[1] : undefined,
    documentId: response.headers.get("x-receiptedit-document-id") || undefined,
    total: response.headers.get("x-receiptedit-total") || undefined,
    remainingMonth: remaining ? Number(remaining) : undefined,
  };
}

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined) return "None";
  return `${Number(value.toFixed(4))}%`;
}
