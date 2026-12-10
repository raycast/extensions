export function parseAddresses(value: string): string[] {
  return value
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function isEmailAddress(value: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}

export function addressError(value: string | undefined, required: boolean): string | undefined {
  const addresses = parseAddresses(value ?? "");
  if (required && addresses.length === 0) return "Add at least one recipient";
  const invalid = addresses.find((address) => !isEmailAddress(address));
  return invalid ? `${invalid} is not an email address` : undefined;
}

export function recipientFields(values: { readonly to: string; readonly cc: string }): {
  to: string[];
  cc?: string[];
} {
  const cc = parseAddresses(values.cc);
  return { to: parseAddresses(values.to), ...(cc.length > 0 ? { cc } : {}) };
}
