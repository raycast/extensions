import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { useCallback, useSyncExternalStore } from "react";
import { WizardDraft, emptyDraft, DraftServer, SmbConfig, newServerId } from "./types";

export type WizardStep = "discover" | "configure";

type Listener = () => void;

const SESSION_KEY = "smb-network-shares-wizard-session";
const DEFAULT_SESSION_MINUTES = 5;
const MAX_SESSION_MINUTES = 30 * 24 * 60;

type WizardPreferences = {
  draftResumeMinutes?: string;
};

function sessionMaxAgeMs(): number {
  const raw = getPreferenceValues<WizardPreferences>().draftResumeMinutes;
  const value = raw == null || raw.trim() === "" ? DEFAULT_SESSION_MINUTES : Number(raw);
  const minutes =
    Number.isInteger(value) && value >= 0 ? Math.min(value, MAX_SESSION_MINUTES) : DEFAULT_SESSION_MINUTES;
  return minutes * 60 * 1000;
}

export type WizardSession = {
  step: WizardStep;
  draft: WizardDraft;
  updatedAt: string;
};

let draft: WizardDraft = emptyDraft();
let step: WizardStep = "discover";
let persistTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

function normalizeDraft(d: WizardDraft): WizardDraft {
  return {
    ...emptyDraft(),
    ...d,
    servers: (d.servers || []).map((s) => ({
      ...s,
      origin: s.origin || "discovered",
    })),
    removedConfiguredIds: d.removedConfiguredIds || [],
    clearedAlternateIds: d.clearedAlternateIds || [],
    selectedIds: d.selectedIds || [],
    configureServerId: d.configureServerId || "",
    creds: d.creds || {},
    availableShares: d.availableShares || {},
    selectedShares: d.selectedShares || {},
    altHosts: d.altHosts || {},
  };
}

function sanitizeDraftCredentials(d: WizardDraft): WizardDraft {
  const creds: WizardDraft["creds"] = {};
  for (const [id, c] of Object.entries(d.creds || {})) {
    creds[id] = { username: c.username || "" };
  }
  return { ...normalizeDraft(d), creds };
}

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    void persistWizardSession();
  }, 200);
}

async function persistWizardSession() {
  if (sessionMaxAgeMs() === 0) {
    await LocalStorage.removeItem(SESSION_KEY);
    return;
  }
  const sanitized = sanitizeDraftCredentials(draft);
  const hasProgress =
    sanitized.servers.length > 0 ||
    sanitized.selectedIds.length > 0 ||
    sanitized.removedConfiguredIds.length > 0 ||
    sanitized.clearedAlternateIds.length > 0 ||
    Object.keys(sanitized.selectedShares).length > 0 ||
    Object.keys(sanitized.altHosts).length > 0 ||
    step !== "discover";
  if (!hasProgress) {
    await LocalStorage.removeItem(SESSION_KEY);
    return;
  }
  const session: WizardSession = {
    step,
    draft: sanitized,
    updatedAt: new Date().toISOString(),
  };
  await LocalStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function loadWizardSession(): Promise<WizardSession | null> {
  const raw = await LocalStorage.getItem<string>(SESSION_KEY);
  if (!raw) return null;
  const maxAgeMs = sessionMaxAgeMs();
  if (maxAgeMs === 0) {
    await LocalStorage.removeItem(SESSION_KEY);
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { step?: string; draft?: WizardDraft; updatedAt?: string };
    if (!parsed?.draft || !parsed.step) {
      await LocalStorage.removeItem(SESSION_KEY);
      return null;
    }
    const rawStep = parsed.step === "discover" ? "discover" : "configure";
    if (!["discover", "configure"].includes(rawStep)) {
      await LocalStorage.removeItem(SESSION_KEY);
      return null;
    }
    const updatedMs = parsed.updatedAt ? Date.parse(parsed.updatedAt) : Number.NaN;
    const ageMs = Date.now() - updatedMs;
    if (!Number.isFinite(updatedMs) || ageMs < 0 || ageMs > maxAgeMs) {
      await LocalStorage.removeItem(SESSION_KEY);
      return null;
    }
    return {
      step: rawStep as WizardStep,
      draft: sanitizeDraftCredentials(parsed.draft),
      updatedAt: parsed.updatedAt || "",
    };
  } catch {
    await LocalStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export async function clearWizardSession() {
  if (persistTimer) clearTimeout(persistTimer);
  await LocalStorage.removeItem(SESSION_KEY);
}

export function getWizardDraft(): WizardDraft {
  return draft;
}

export function getWizardStep(): WizardStep {
  return step;
}

export function setWizardStep(next: WizardStep) {
  step = next;
  schedulePersist();
  emit();
}

export function setWizardDraft(update: WizardDraft | ((prev: WizardDraft) => WizardDraft)) {
  draft = normalizeDraft(typeof update === "function" ? update(draft) : update);
  schedulePersist();
  emit();
}

export function applyWizardSession(session: WizardSession) {
  draft = sanitizeDraftCredentials(session.draft);
  step = session.step;
  emit();
}

export function resetWizardDraft() {
  draft = emptyDraft();
  step = "discover";
  if (persistTimer) clearTimeout(persistTimer);
  void clearWizardSession();
  emit();
}

export function hydrateWizardFromConfig(config: SmbConfig) {
  const servers: DraftServer[] = config.servers.map((s) => ({
    id: s.id || newServerId(),
    label: s.label,
    host: s.host,
    origin: "configured" as const,
  }));
  const selectedIds = servers.map((s) => s.id);
  const creds: WizardDraft["creds"] = {};
  const selectedShares: WizardDraft["selectedShares"] = {};
  const availableShares: WizardDraft["availableShares"] = {};
  const altHosts: WizardDraft["altHosts"] = {};
  for (const s of config.servers) {
    const id = s.id;
    creds[id] = { username: s.username || "" };
    selectedShares[id] = [...(s.shares || [])];
    availableShares[id] = [...(s.shares || [])];
    altHosts[id] = (s.altHosts || []).join(", ");
  }
  draft = {
    servers,
    selectedIds,
    configureServerId: selectedIds[0] || "",
    removedConfiguredIds: [],
    clearedAlternateIds: [],
    creds,
    availableShares,
    selectedShares,
    altHosts,
  };
  step = "discover";
  if (persistTimer) clearTimeout(persistTimer);
  void clearWizardSession();
  emit();
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shared draft store — works across Raycast navigation `push` (context does not). */
export function useWizard() {
  const current = useSyncExternalStore(subscribe, getWizardDraft, getWizardDraft);
  const setDraft = useCallback((update: WizardDraft | ((prev: WizardDraft) => WizardDraft)) => {
    setWizardDraft(update);
  }, []);
  const hydrateFromConfig = useCallback((config: SmbConfig) => {
    hydrateWizardFromConfig(config);
  }, []);
  const reset = useCallback(() => {
    resetWizardDraft();
  }, []);
  return { draft: current, setDraft, hydrateFromConfig, reset };
}
