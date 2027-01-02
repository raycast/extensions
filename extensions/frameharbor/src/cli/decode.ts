export type Decoder<T> = (value: unknown, at: string) => T;
export type Decoded<D> = D extends Decoder<infer T> ? T : never;

export class DecodeError extends Error {
  constructor(at: string, expected: string) {
    super(`${at || "document"} should be ${expected}`);
    this.name = "DecodeError";
  }
}

export const string: Decoder<string> = (value, at) => {
  if (typeof value !== "string") throw new DecodeError(at, "a string");
  return value;
};

export const number: Decoder<number> = (value, at) => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new DecodeError(at, "a number");
  return value;
};

export const boolean: Decoder<boolean> = (value, at) => {
  if (typeof value !== "boolean") throw new DecodeError(at, "true or false");
  return value;
};

export function timestamp(value: unknown, at: string): Date {
  const date = new Date(string(value, at));
  if (Number.isNaN(date.getTime())) throw new DecodeError(at, "a timestamp");
  return date;
}

export function nullable<T>(decoder: Decoder<T>): Decoder<T | null> {
  return (value, at) => (value === null || value === undefined ? null : decoder(value, at));
}

export function array<T>(decoder: Decoder<T>): Decoder<T[]> {
  return (value, at) => {
    if (!Array.isArray(value)) throw new DecodeError(at, "a list");
    return value.map((item, index) => decoder(item, `${at}[${index}]`));
  };
}

export function oneOf<const T extends string>(...options: T[]): Decoder<T> {
  return (value, at) => {
    const match = options.find((option) => option === value);
    if (match === undefined) throw new DecodeError(at, `one of ${options.join(", ")}`);
    return match;
  };
}

export function object<F extends Record<string, Decoder<unknown>>>(
  fields: F,
): Decoder<{ [K in keyof F]: Decoded<F[K]> }> {
  return (value, at) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new DecodeError(at, "an object");
    const record = value as Record<string, unknown>;
    const entries = Object.entries(fields).map(([key, decoder]) => {
      const field = Object.hasOwn(record, key) ? record[key] : undefined;
      return [key, decoder(field, at ? `${at}.${key}` : key)];
    });
    return Object.fromEntries(entries);
  };
}
