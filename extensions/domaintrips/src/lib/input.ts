export function hostOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/^[^@]*@/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
}

export function portOf(value: string): number | undefined {
  const match = /^(?:[a-z][a-z0-9+.-]*:\/\/)?[^/?#]*:(\d+)(?:[/?#]|$)/i.exec(value.trim());
  const port = match ? Number(match[1]) : 0;
  return port > 0 && port < 65536 ? port : undefined;
}

export function urlOf(value: string): string {
  const text = value.trim();
  return /^https?:\/\//i.test(text) ? text : `https://${text}`;
}
