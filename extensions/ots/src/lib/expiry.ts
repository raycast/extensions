export type ExpiryOption = { value: string; seconds: number; label: string; shortLabel: string };

export const EXPIRY_OPTIONS: ExpiryOption[] = [
  { value: "300", seconds: 300, label: "5 minutes", shortLabel: "5m" },
  { value: "1800", seconds: 1800, label: "30 minutes", shortLabel: "30m" },
  { value: "3600", seconds: 3600, label: "1 hour", shortLabel: "1h" },
  { value: "21600", seconds: 21600, label: "6 hours", shortLabel: "6h" },
  { value: "86400", seconds: 86400, label: "24 hours", shortLabel: "24h" },
  { value: "259200", seconds: 259200, label: "3 days", shortLabel: "3 days" },
  { value: "604800", seconds: 604800, label: "7 days", shortLabel: "7 days" },
];

export const DEFAULT_EXPIRY = "86400";

export function findExpiry(value: string): ExpiryOption {
  return (
    EXPIRY_OPTIONS.find((option) => option.value === value) ??
    EXPIRY_OPTIONS.find((option) => option.value === DEFAULT_EXPIRY)!
  );
}
