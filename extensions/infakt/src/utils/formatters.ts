/** For widgets, where there is little room and the grosze do not matter. */
export function formatRoundPrice(number: number, currency: string) {
  return new Intl.NumberFormat("pl-PL", { style: "currency", currency, maximumFractionDigits: 0 }).format(number / 100);
}

export function formatPrice(number: number, currency?: string | null) {
  return new Intl.NumberFormat("pl-PL", {
    style: "currency",
    currency: currency || "PLN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number / 100);
}
