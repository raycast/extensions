const integerFormat = new Intl.NumberFormat("it-IT", { useGrouping: true });
const basisPointsPerWhole = 10_000n;

function formatCents(cents: bigint): string {
  const decimals = (cents % 100n).toString().padStart(2, "0");
  return `${integerFormat.format(cents / 100n)},${decimals}`;
}

function divideAndRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

export function parseVatRate(input: string): number | null {
  const text = input.trim();
  if (!/^\d{1,3}(?:[,.]\d{1,2})?$/.test(text)) return null;

  const rate = Number(text.replace(",", "."));
  return rate <= 100 ? rate : null;
}

export function calculateVat(input: string, rate: number) {
  const amount = input.trim();
  const match =
    /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(amount) ??
    /^(\d+)(?:[,.](\d{1,2}))?$/.exec(amount);
  if (!match) return null;

  const [, euros, decimals = ""] = match;
  const cents =
    BigInt(euros.replaceAll(".", "")) * 100n + BigInt(decimals.padEnd(2, "0"));
  const multiplier = basisPointsPerWhole + BigInt(Math.round(rate * 100));
  const net = divideAndRound(cents * basisPointsPerWhole, multiplier);
  const gross = divideAndRound(cents * multiplier, basisPointsPerWhole);

  return {
    net: formatCents(net),
    gross: formatCents(gross),
    removedVat: formatCents(cents - net),
    addedVat: formatCents(gross - cents),
  };
}
