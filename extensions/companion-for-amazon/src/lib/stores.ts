export interface Store {
  /** Domain without "www.amazon.", also used as the store ID */
  id: string;
  name: string;
  flag: string;
  /** Only needed for search suggestions */
  marketplaceId: string;
}

export const STORES: Store[] = [
  { id: "com", name: "United States", flag: "🇺🇸", marketplaceId: "ATVPDKIKX0DER" },
  { id: "de", name: "Germany", flag: "🇩🇪", marketplaceId: "A1PA6795UKMFR9" },
  { id: "co.uk", name: "United Kingdom", flag: "🇬🇧", marketplaceId: "A1F83G8C2ARO7P" },
  { id: "fr", name: "France", flag: "🇫🇷", marketplaceId: "A13V1IB3VIYZZH" },
  { id: "it", name: "Italy", flag: "🇮🇹", marketplaceId: "APJ6JRA9NG5V4" },
  { id: "es", name: "Spain", flag: "🇪🇸", marketplaceId: "A1RKKUPIHCS9HS" },
  { id: "nl", name: "Netherlands", flag: "🇳🇱", marketplaceId: "A1805IZSGTT6HS" },
  { id: "com.be", name: "Belgium", flag: "🇧🇪", marketplaceId: "AMEN7PMS3EDWL" },
  { id: "pl", name: "Poland", flag: "🇵🇱", marketplaceId: "A1C3SOZRARQ6R3" },
  { id: "se", name: "Sweden", flag: "🇸🇪", marketplaceId: "A2NODRKZP88ZB9" },
  { id: "ie", name: "Ireland", flag: "🇮🇪", marketplaceId: "A28R8C7NBKEWEA" },
  { id: "com.tr", name: "Turkey", flag: "🇹🇷", marketplaceId: "A33AVAJ2PDY3EV" },
  { id: "ca", name: "Canada", flag: "🇨🇦", marketplaceId: "A2EUQ1WTGCTBG2" },
  { id: "com.mx", name: "Mexico", flag: "🇲🇽", marketplaceId: "A1AM78C64UM0Y8" },
  { id: "com.br", name: "Brazil", flag: "🇧🇷", marketplaceId: "A2Q3Y263D00KWC" },
  { id: "co.jp", name: "Japan", flag: "🇯🇵", marketplaceId: "A1VC38T7YXB528" },
  { id: "in", name: "India", flag: "🇮🇳", marketplaceId: "A21TJRUUN4KGV" },
  { id: "com.au", name: "Australia", flag: "🇦🇺", marketplaceId: "A39IBJ37TRP1C6" },
  { id: "sg", name: "Singapore", flag: "🇸🇬", marketplaceId: "A19VAU5U5O7RUS" },
  { id: "ae", name: "United Arab Emirates", flag: "🇦🇪", marketplaceId: "A2VIGQ35RCS4UG" },
  { id: "sa", name: "Saudi Arabia", flag: "🇸🇦", marketplaceId: "A17E79C6D8DWNP" },
  { id: "eg", name: "Egypt", flag: "🇪🇬", marketplaceId: "ARBP9OOSHTCHU" },
  { id: "co.za", name: "South Africa", flag: "🇿🇦", marketplaceId: "AE08WJ6YKNBMC" },
];

export function storeById(id: string | undefined): Store {
  return STORES.find((s) => s.id === id) ?? STORES[0];
}

export function storeHost(store: Store): string {
  return `www.amazon.${store.id}`;
}

export function storeUrl(store: Store, path: string): string {
  return new URL(path, `https://${storeHost(store)}`).toString();
}

/** Store for a link, e.g. https://www.amazon.co.uk/dp/… or https://smile.amazon.de/… */
export function storeFromUrl(text: string): Store | undefined {
  const host = /https?:\/\/(?:[\w-]+\.)?amazon\.([a-z.]+)(?=[/:?#]|$)/i.exec(text.trim())?.[1]?.toLowerCase();
  return STORES.find((s) => s.id === host);
}

export function productUrl(store: Store, asin: string): string {
  return storeUrl(store, `/dp/${asin}`);
}
