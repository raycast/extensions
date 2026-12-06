import { validateBatchSize } from "./bulk";
import { isProfileReferenceId } from "./profile-meta";
import { type PasswordConfig } from "./types";
import { containsSecretField, validateConfig } from "./validate";
import { hasDangerousKey, isRecord } from "./versioned-document";

export function readApplyProfileId(context: unknown): string | null {
  if (!isRecord(context) || hasDangerousKey(context) || containsSecretField(context)) {
    return null;
  }
  const keys = Object.keys(context);
  if (
    keys.length !== 1 ||
    typeof context.applyProfileId !== "string" ||
    !isProfileReferenceId(context.applyProfileId)
  ) {
    return null;
  }
  return context.applyProfileId;
}

export function readEditProfileId(context: unknown): string | null {
  if (!isRecord(context) || hasDangerousKey(context) || containsSecretField(context)) {
    return null;
  }
  const keys = Object.keys(context);
  if (keys.length !== 1 || typeof context.editProfileId !== "string" || !isProfileReferenceId(context.editProfileId)) {
    return null;
  }
  return context.editProfileId;
}

export type BulkLaunch =
  { kind: "profile"; profileId: string; count: number } | { kind: "snapshot"; config: PasswordConfig; count: number };

export function readBulkLaunch(context: unknown): BulkLaunch | null {
  if (context === undefined || context === null) {
    return null;
  }
  if (!isRecord(context) || hasDangerousKey(context) || containsSecretField(context)) {
    return null;
  }
  const keys = Object.keys(context);
  if (typeof context.count !== "number" || !validateBatchSize(context.count)) {
    return null;
  }
  if (keys.length === 2 && keys.includes("profileId") && keys.includes("count")) {
    if (typeof context.profileId !== "string" || !isProfileReferenceId(context.profileId)) {
      return null;
    }
    return { kind: "profile", profileId: context.profileId, count: context.count };
  }
  if (keys.length === 2 && keys.includes("config") && keys.includes("count")) {
    const validated = validateConfig(context.config);
    if (!validated.ok || containsSecretField(context.config)) {
      return null;
    }
    return { kind: "snapshot", config: validated.config, count: context.count };
  }
  return null;
}
