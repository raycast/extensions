type Token = number | string;

function tokenize(version: string): Token[] {
  return (version.match(/\d+|[a-z]+/gi) ?? []).map((part) => (/^\d/.test(part) ? Number(part) : part.toLowerCase()));
}

function rank(token: Token | undefined): number {
  if (typeof token === "string") return 0;
  return token === undefined ? 1 : 2;
}

function compareTokens(left: Token | undefined, right: Token | undefined): number {
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "string" && typeof right === "string") return left < right ? -1 : left > right ? 1 : 0;
  if (left === 0 && right === undefined) return 0;
  if (left === undefined && right === 0) return 0;
  return rank(left) - rank(right);
}

export function compareVersions(left: string, right: string): number {
  const leftTokens = tokenize(left);
  const rightTokens = tokenize(right);
  for (let index = 0; index < Math.max(leftTokens.length, rightTokens.length); index++) {
    const order = compareTokens(leftTokens[index], rightTokens[index]);
    if (order !== 0) return Math.sign(order);
  }
  return 0;
}

export function isNewer(candidate: string, installed: string): boolean {
  return compareVersions(candidate, installed) > 0;
}
