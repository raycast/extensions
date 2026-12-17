// Minimal key-value storage abstraction so the session repository can be unit
// tested against an in-memory backend, while production uses Raycast
// LocalStorage. Values are always strings (JSON).

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}
