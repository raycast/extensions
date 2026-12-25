export function usd(value: number | null | undefined, options: { sign?: boolean } = {}): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  const abs = Math.abs(value);
  const digits = abs > 0 && abs < 1 ? 6 : abs < 1000 ? 2 : 0;
  const formatted = abs.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits });
  const sign = value < 0 ? "-" : options.sign && value > 0 ? "+" : "";
  return `${sign}${formatted}`;
}

export function compactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  if (Math.abs(value) < 1000) return usd(value);
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  });
}

export function pct(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

export function num(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function short(address: string | null | undefined): string {
  if (!address) return "–";
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export function yesNo(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return "–";
  return value ? "Yes" : "No";
}

export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
