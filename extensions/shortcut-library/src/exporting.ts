export function exportFileName(date = new Date()): string {
  const stamp = date.toISOString().replace("T", "_").replace(/[:.]/g, "-").slice(0, 23);
  return `shortcuts-${stamp}.json`;
}
