import { LocalStorage } from "@raycast/api";
import { getCredentials, TOKEN_KEY, type Credentials } from "./credentials";

const TOKEN_URL = "https://api.myikas.com/api/admin/oauth/token";
const GRAPHQL_URL = "https://api.myikas.com/api/v2/admin/graphql";
/** Renew the token a bit before ikas expires it. */
const EXPIRY_MARGIN_MS = 5 * 60 * 1000;

interface StoredToken {
  clientId: string;
  accessToken: string;
  expiresAt: number;
}

export class IkasError extends Error {
  constructor(
    message: string,
    /** setup: not connected yet. auth: credentials or permissions are wrong. */
    readonly kind: "setup" | "auth" | "api" | "network",
  ) {
    super(message);
    this.name = "IkasError";
  }
}

const NETWORK_MESSAGE = "ikas'a ulaşılamadı. İnternet bağlantını kontrol et.";

async function requestToken(clientId: string, clientSecret: string): Promise<StoredToken> {
  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
    });
  } catch {
    throw new IkasError(NETWORK_MESSAGE, "network");
  }

  const body = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!response.ok || !body?.access_token) {
    throw new IkasError("ikas bu Client ID ve Client Secret'ı kabul etmedi.", "auth");
  }

  const lifetimeMs = (body.expires_in ?? 14400) * 1000;
  return { clientId, accessToken: body.access_token, expiresAt: Date.now() + lifetimeMs - EXPIRY_MARGIN_MS };
}

async function getToken(forceNew = false): Promise<string> {
  const credentials = await getCredentials();
  if (!credentials) throw new IkasError("Başlamak için ikas mağazanı bağla.", "setup");

  if (!forceNew) {
    const raw = await LocalStorage.getItem<string>(TOKEN_KEY);
    if (raw) {
      try {
        const stored = JSON.parse(raw) as StoredToken;
        if (stored.clientId === credentials.clientId && stored.expiresAt > Date.now()) return stored.accessToken;
      } catch {
        // Corrupt cache: fall through and request a new token.
      }
    }
  }

  const token = await requestToken(credentials.clientId, credentials.clientSecret);
  await LocalStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token.accessToken;
}

async function post(query: string, variables: Record<string, unknown>, token: string): Promise<Response> {
  try {
    return await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables }),
    });
  } catch {
    throw new IkasError(NETWORK_MESSAGE, "network");
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  if (response.status === 401 || response.status === 403) {
    throw new IkasError(
      "Özel uygulamanın erişimi yok. Erişim İzinleri'nde Ürünler ve Siparişler için Görüntüleme'yi işaretle.",
      "auth",
    );
  }
  if (response.status === 429) {
    throw new IkasError("ikas'a çok fazla istek gitti. Birkaç saniye sonra tekrar dene.", "api");
  }
  const body = (await response.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (body?.errors?.length) throw new IkasError(body.errors[0].message, "api");
  if (!response.ok || !body?.data) throw new IkasError(`ikas bir hata döndürdü (HTTP ${response.status}).`, "api");
  return body.data;
}

/** ikas scope codes as the admin's access permissions screen names them. */
const SCOPE_LABELS: Record<string, string> = {
  read_orders: "Siparişler > Görüntüleme",
  write_orders: "Siparişler > Düzenleme",
  read_products: "Ürünler > Görüntüleme",
  write_products: "Ürünler > Düzenleme",
  read_customers: "Müşteriler > Görüntüleme",
};

const PERMISSION_ERROR = /permission|scope|yetki|forbidden|unauthori[sz]ed|not allowed/i;

/**
 * Runs an ikas Admin GraphQL query. Renews the token once if ikas says it is no longer valid.
 * scope names the permission the call needs beyond reading orders and products, such as
 * write_orders; when ikas refuses it, the error names the box to tick in the admin's
 * access permissions instead of asking to reconnect the store.
 */
export async function ikasQuery<T>(query: string, variables: Record<string, unknown> = {}, scope?: string): Promise<T> {
  let renewed = false;
  let response = await post(query, variables, await getToken());
  if (response.status === 401 || response.status === 403) {
    response = await post(query, variables, await getToken(true));
    renewed = true;
  }
  if (!scope) return readResponse<T>(response);

  const missingScope = new IkasError(
    `Bu işlem için özel uygulamanın Erişim İzinleri'nde "${SCOPE_LABELS[scope] ?? scope}" iznini işaretle.`,
    "api",
  );
  const refused = (error: unknown) =>
    error instanceof IkasError && error.kind === "api" && PERMISSION_ERROR.test(error.message);

  if (response.status === 401 || response.status === 403) throw missingScope;
  try {
    return await readResponse<T>(response);
  } catch (error) {
    if (!refused(error)) throw error;
    if (renewed) throw missingScope;
  }
  // A token issued before the permission was ticked does not carry it, so try once with a
  // fresh one. A refused call changed nothing, so repeating it is safe.
  response = await post(query, variables, await getToken(true));
  if (response.status === 401 || response.status === 403) throw missingScope;
  try {
    return await readResponse<T>(response);
  } catch (error) {
    throw refused(error) ? missingScope : error;
  }
}

const VERIFY_QUERY = `
  query verify {
    getMerchant { storeName }
    listOrder(pagination: { page: 1, limit: 1 }) { count }
    listProduct(pagination: { page: 1, limit: 1 }) { count }
  }
`;

/**
 * Checks new credentials before they are saved: the token, and that the app can read orders and products.
 * Returns the store name ikas reports for these credentials.
 */
export async function verifyCredentials(credentials: Credentials): Promise<string | null> {
  const token = await requestToken(credentials.clientId, credentials.clientSecret);
  const response = await post(VERIFY_QUERY, {}, token.accessToken);
  const data = await readResponse<{ getMerchant: { storeName: string | null } }>(response).catch((error: unknown) => {
    if (error instanceof IkasError && error.kind === "api" && PERMISSION_ERROR.test(error.message)) {
      throw new IkasError(
        "Özel uygulamada Erişim İzinleri'nden Ürünler ve Siparişler için Görüntüleme'yi işaretle.",
        "auth",
      );
    }
    throw error;
  });
  await LocalStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return data.getMerchant.storeName;
}
