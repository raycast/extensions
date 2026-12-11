export function compact(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function signed(n: number): string {
  return (n > 0 ? "+" : n < 0 ? "−" : "±") + compact(Math.abs(n));
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
