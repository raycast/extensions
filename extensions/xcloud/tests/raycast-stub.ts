// The parts of @raycast/api that src/lib uses, which only exists inside Raycast
export const preferences = { apiToken: "1|test", dashboardUrl: "https://app.xcloud.host" } as Record<string, unknown>;
export const getPreferenceValues = () => preferences;

const store = new Map<string, string>();
export const LocalStorage = {
  getItem: async (key: string) => store.get(key),
  setItem: async (key: string, value: string) => void store.set(key, value),
  clear: async () => store.clear(),
};

const names = new Proxy({} as Record<string, string>, { get: (_target, name) => String(name) });
export const Color = names;
export const Icon = names;
export const open = async () => undefined;
export const closeMainWindow = async () => undefined;
export const Action = { Style: names };
