import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

// Unofficial API, reverse-engineered from app.listonic.com (web:4.0.0). May break without notice.
const BASE = "https://api.listonic.com";
// Public client credentials shipped in the web app's JS bundle.
const CLIENT_AUTH = Buffer.from("listonicv2:fjdfsoj9874jdfhjkh34jkhffdfff").toString("base64");

export type ShoppingList = { Id: string; Name: string; ItemsCount: number; CheckedItemsCount: number; Deleted: number };
export type Item = {
  Id: string;
  Name: string;
  Description: string;
  Amount: string | null;
  Unit: string;
  CategoryId: number;
  Checked: number;
  CheckedChangeDate: string | null;
  Deleted: number;
};
export type Category = { Id: string; Name: string; IconId: number; Order: number; IconUrl?: string };
export type ItemPatch = Partial<Pick<Item, "Name" | "Description" | "Amount" | "Unit" | "CategoryId" | "Checked">>;

async function deviceId() {
  let id = await LocalStorage.getItem<string>("deviceId");
  if (!id) await LocalStorage.setItem("deviceId", (id = randomUUID()));
  return id;
}

// The server rotates the refresh token on every refresh, so the latest one lives in LocalStorage.
// The preference only seeds it; if the user pastes a new one, it wins.
const prefs = () => getPreferenceValues<Preferences>();

// Concurrent 401s share one exchange: the refresh token rotates, so a second exchange would use a spent token.
let pending: Promise<string> | undefined;
const refresh = () => (pending ??= exchange().finally(() => (pending = undefined)));

async function exchange(): Promise<string> {
  const pref = prefs().refreshToken.trim();
  const seeded = await LocalStorage.getItem<string>("seedToken");
  const current = seeded === pref ? ((await LocalStorage.getItem<string>("refreshToken")) ?? pref) : pref;

  const res = await fetch(`${BASE}/api/loginextended?provider=refresh_token&autoMerge=1&autoDestruct=1`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      clientauthorization: `Bearer ${CLIENT_AUTH}`,
      Version: "web:4.0.0",
      DeviceId: await deviceId(),
    },
    body: `refresh_token=${encodeURIComponent(current)}`,
  });
  if (!res.ok) throw new Error(`Login failed (${res.status}). Paste a fresh refresh token in preferences.`);
  const { access_token, refresh_token } = (await res.json()) as { access_token: string; refresh_token: string };
  await LocalStorage.setItem("seedToken", pref);
  await LocalStorage.setItem("refreshToken", refresh_token);
  await LocalStorage.setItem("accessToken", access_token);
  return access_token;
}

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  retry = true,
  culture: string = prefs().categoryLanguage,
): Promise<T> {
  // A new token pasted in preferences means a (possibly different) account: drop the cached access token.
  const fresh = (await LocalStorage.getItem<string>("seedToken")) === prefs().refreshToken.trim();
  const cached = fresh ? await LocalStorage.getItem<string>("accessToken") : undefined;
  const token = cached ?? (await refresh());
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Version: "web:4.0.0",
      Culture: culture, // language of category names and the product catalog
      DeviceId: await deviceId(),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && retry) {
    await LocalStorage.removeItem("accessToken");
    await refresh();
    return call(method, path, body, false, culture);
  }
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const getLists = async () => (await call<ShoppingList[]>("GET", "/api/lists")).filter((l) => !l.Deleted);
export const getItems = async (listId: string) =>
  (await call<Item[]>("GET", `/api/lists/${listId}/items`)).filter((i) => !i.Deleted);
export const getCategories = async () => {
  const [cats, icons] = await Promise.all([
    call<Category[]>("GET", "/api/categoriesv2"),
    call<{ Id: string; IconUrl: string }[]>("GET", "/api/categoryicons"),
  ]);
  const url = new Map(icons.map((i) => [Number(i.Id), i.IconUrl]));
  return cats.map((c) => ({ ...c, IconUrl: url.get(c.IconId) })).sort((a, b) => a.Order - b.Order);
};
export const addItem = (listId: string, item: ItemPatch & { Name: string }) =>
  call<Item>("POST", `/api/lists/${listId}/items`, item);
export const updateItem = (listId: string, itemId: string, patch: ItemPatch) =>
  call<void>("PATCH", `/api/lists/${listId}/items/${itemId}`, patch);
export const deleteItem = (listId: string, itemId: string) =>
  call<void>("DELETE", `/api/lists/${listId}/items/${itemId}`);

// Listonic's product catalog (the web app's autocomplete): product name -> category id.
// Both languages are merged, so a name typed in either one is recognized.
// A plain object, not a Map: useCachedPromise stores results as JSON.
export const getCategoryHints = async () => {
  const hints: Record<string, number> = {};
  for (const culture of ["en", "pl"]) {
    const { Catalog = [] } = await call<{ Catalog?: { Name: string; CategoryId: number }[] }>(
      "GET",
      "/api/prompter",
      undefined,
      true,
      culture,
    );
    for (const p of Catalog) hints[p.Name.trim().toLowerCase()] = p.CategoryId;
  }
  return hints;
};
