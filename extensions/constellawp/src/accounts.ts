// Accounts: the API Token preference is the first one, Manage Accounts adds
// more. Each account carries its own host, and API calls receive the account
// they act for: nothing reads a global "active account" behind their back.

import { LocalStorage } from "@raycast/api";
import { createHash, randomUUID } from "node:crypto";
import { isApiError } from "./api/client";
import { getMe } from "./api/endpoints";
import type { Me } from "./api/types";
import { connectionFor } from "./connection";
import { apiUrlOverride } from "./development";
import { InvalidApiUrlError, InvalidTokenError, resolveHost } from "./host";
import { isDemoMode, mockAccounts } from "./mock-data";

export const PREFERENCES_ACCOUNT_ID = "preferences";

const ACCOUNTS_KEY = "accounts";
const DEFAULT_ACCOUNT_KEY = "default-account-id";
const PREFERENCES_PROFILE_KEY = "preferences-account";

/** What /me tells about the bearer of a token. */
export interface AccountProfile {
  /** Organization name: the label of the account. */
  name: string;
  organizationId?: string;
  userName?: string;
  userEmail?: string;
  role?: string;
  abilities?: string[];
  plan?: string;
  /** `read`, `maintenance`, `local` or `custom`: how the token was made. */
  tokenPreset?: string | null;
  tokenExpiresAt?: string | null;
  checkedAt?: string;
  /** Set when the API refused the token (401): it must be replaced. */
  needsReconnect?: boolean;
}

export interface Account extends AccountProfile {
  id: string;
  /** `preferences`: the API Token preference. `manual`: added in Manage Accounts. */
  source: "preferences" | "manual";
  token: string;
  /** API origin: the region written in the token (or, in development only, DEVELOPMENT_API_URL). */
  host: string;
  /** Why this account cannot be used, for example a malformed token. */
  problem?: string;
}

type StoredAccount = Omit<Account, "source" | "problem">;

interface PreferencesProfile {
  fingerprint: string;
  profile: AccountProfile;
}

/** Identifies a token in storage without keeping a second copy of it. */
function fingerprint(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

function profileFromMe(me: Me): AccountProfile {
  return {
    name: me.organization.name?.trim() || me.user.name,
    organizationId: me.organization.id,
    userName: me.user.name,
    userEmail: me.user.email,
    role: me.user.role,
    abilities: me.abilities,
    plan: me.organization.plan,
    tokenPreset: me.token?.preset ?? null,
    tokenExpiresAt: me.token?.expires_at ?? null,
    checkedAt: new Date().toISOString(),
    needsReconnect: false,
  };
}

async function readJson<T>(key: string): Promise<T | undefined> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

async function getStoredAccounts(): Promise<StoredAccount[]> {
  return (await readJson<StoredAccount[]>(ACCOUNTS_KEY)) ?? [];
}

async function saveStoredAccounts(accounts: StoredAccount[]): Promise<void> {
  await LocalStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function describeProblem(error: unknown): string {
  if (error instanceof InvalidTokenError || error instanceof InvalidApiUrlError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

/** The account of the API Token preference, with what /me said last time. */
async function preferencesAccount(token: string): Promise<Account> {
  const cached = await readJson<PreferencesProfile>(PREFERENCES_PROFILE_KEY);
  const profile = cached?.fingerprint === fingerprint(token) ? cached.profile : undefined;
  const account: Account = {
    id: PREFERENCES_ACCOUNT_ID,
    source: "preferences",
    token,
    host: "",
    name: profile?.name ?? "Default Account",
    ...profile,
  };

  try {
    account.host = resolveHost(token, apiUrlOverride());
  } catch (error) {
    account.problem = `API Token preference: ${describeProblem(error)}`;
  }

  return account;
}

/**
 * Every account, the preference one first. Reads storage only: call
 * refreshAccount() to ask /me again.
 */
export async function loadAccounts(preferenceToken?: string): Promise<Account[]> {
  if (isDemoMode()) return mockAccounts;

  const accounts: Account[] = [];
  if (preferenceToken) accounts.push(await preferencesAccount(preferenceToken));
  for (const stored of await getStoredAccounts()) {
    accounts.push({ ...stored, source: "manual" });
  }
  return accounts;
}

export async function getDefaultAccountId(): Promise<string | undefined> {
  if (isDemoMode()) return mockAccounts[0]?.id;
  return (await LocalStorage.getItem<string>(DEFAULT_ACCOUNT_KEY)) ?? undefined;
}

/** Chosen in Manage Accounts only. A command's dropdown never writes it. */
export async function setDefaultAccountId(id: string): Promise<void> {
  if (isDemoMode()) return;
  await LocalStorage.setItem(DEFAULT_ACCOUNT_KEY, id);
}

/** The account to start from: the chosen default, else the first usable one. */
export function pickDefaultAccount(accounts: Account[], defaultId?: string): Account | undefined {
  return (
    accounts.find((account) => account.id === defaultId && !account.problem) ??
    accounts.find((account) => !account.problem) ??
    accounts[0]
  );
}

/** Check a token against /me and return its host and profile. Throws on any refusal. */
async function checkToken(token: string): Promise<{ host: string; profile: AccountProfile }> {
  const host = resolveHost(token, apiUrlOverride());
  try {
    const me = await getMe(connectionFor({ host, token }));
    return { host, profile: profileFromMe(me) };
  } catch (error) {
    if (isApiError(error) && error.status === 401) {
      throw new Error("ConstellaWP refused this token. It may have been revoked or mistyped.");
    }
    throw error;
  }
}

/** Validate a token with /me, then save it as a new account. */
export async function addAccount(rawToken: string): Promise<Account> {
  const token = rawToken.trim();
  const accounts = await getStoredAccounts();
  if (accounts.some((account) => account.token === token)) {
    throw new Error("This token is already saved in Manage Accounts.");
  }

  const { host, profile } = await checkToken(token);
  const stored: StoredAccount = { id: randomUUID(), token, host, ...profile };
  await saveStoredAccounts([...accounts, stored]);
  return { ...stored, source: "manual" };
}

/** Replace the token of a saved account, after checking the new one with /me. */
export async function replaceAccountToken(id: string, rawToken: string): Promise<Account> {
  const token = rawToken.trim();
  const accounts = await getStoredAccounts();
  const index = accounts.findIndex((account) => account.id === id);
  if (index === -1) throw new Error("This account no longer exists.");
  if (accounts.some((account) => account.id !== id && account.token === token)) {
    throw new Error("This token is already saved for another account.");
  }

  const { host, profile } = await checkToken(token);
  accounts[index] = { id, token, host, ...profile };
  await saveStoredAccounts(accounts);
  return { ...accounts[index], source: "manual" };
}

export async function deleteAccount(id: string): Promise<void> {
  const accounts = await getStoredAccounts();
  await saveStoredAccounts(accounts.filter((account) => account.id !== id));
  if ((await getDefaultAccountId()) === id) await LocalStorage.removeItem(DEFAULT_ACCOUNT_KEY);
}

async function saveProfile(account: Account, profile: AccountProfile): Promise<void> {
  if (account.source === "preferences") {
    const entry: PreferencesProfile = { fingerprint: fingerprint(account.token), profile };
    await LocalStorage.setItem(PREFERENCES_PROFILE_KEY, JSON.stringify(entry));
    return;
  }

  const accounts = await getStoredAccounts();
  const index = accounts.findIndex((stored) => stored.id === account.id);
  if (index === -1) return;
  accounts[index] = { ...accounts[index], ...profile };
  await saveStoredAccounts(accounts);
}

/**
 * Ask /me again and keep its answer. A 401 marks the account as needing a new
 * token, without erasing the old one, then rethrows.
 */
export async function refreshAccount(account: Account): Promise<Account> {
  if (isDemoMode() || account.problem) return account;

  try {
    const profile = profileFromMe(await getMe(connectionFor(account)));
    await saveProfile(account, profile);
    return { ...account, ...profile };
  } catch (error) {
    if (isApiError(error) && error.status === 401) await markNeedsReconnect(account);
    throw error;
  }
}

/** Flag an account whose token the API refused, so Manage Accounts says so. */
export async function markNeedsReconnect(account: Account): Promise<void> {
  if (isDemoMode() || account.needsReconnect) return;
  await saveProfile(account, { ...profileOf(account), needsReconnect: true });
}

function profileOf(account: Account): AccountProfile {
  return {
    name: account.name,
    organizationId: account.organizationId,
    userName: account.userName,
    userEmail: account.userEmail,
    role: account.role,
    abilities: account.abilities,
    plan: account.plan,
    tokenPreset: account.tokenPreset,
    tokenExpiresAt: account.tokenExpiresAt,
    checkedAt: account.checkedAt,
    needsReconnect: account.needsReconnect,
  };
}

/** Abilities and plan are read again after this long, so a new token preset shows up. */
const PROFILE_MAX_AGE_MS = 12 * 3_600_000;

/** Whether the account's profile was never read from /me, or long ago. */
export function needsCheck(account: Account): boolean {
  if (!account.checkedAt) return true;
  return Date.now() - new Date(account.checkedAt).getTime() > PROFILE_MAX_AGE_MS;
}

/** Whether the token may use an ability. Unknown abilities (never checked) count as allowed. */
export function can(account: Account, ability: string): boolean {
  return account.abilities === undefined || account.abilities.includes(ability);
}
