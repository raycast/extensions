/**
 * Triage health flags for a computer: the "is this Mac OK?" signals behind the
 * detail view's health headline. Returns readable labels, empty when healthy.
 */
import type { ComputerInventory } from "./types";

const STALE_DAYS = 30;

function daysSince(iso?: string): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  if (isNaN(t)) return undefined;
  return Math.floor((Date.now() - t) / 86_400_000);
}

export function computerHealthFlags(c: ComputerInventory): string[] {
  const flags: string[] = [];
  const g = c.general;

  const fileVault =
    c.operatingSystem?.fileVault2Status ??
    c.diskEncryption?.bootPartitionEncryptionDetails?.partitionFileVault2State;
  if (fileVault && /not[_ ]?encrypted|unencrypted|decrypt|disabled/i.test(fileVault)) {
    flags.push("FileVault off");
  }
  if (g?.remoteManagement?.managed === false) flags.push("Unmanaged");
  if (c.security?.gatekeeperStatus && /disabled|off/i.test(c.security.gatekeeperStatus)) {
    flags.push("Gatekeeper off");
  }
  if (c.security?.sipStatus && /disabled|off/i.test(c.security.sipStatus)) flags.push("SIP off");

  const days = daysSince(g?.lastContactTime);
  if (days !== undefined && days > STALE_DAYS) flags.push(`Not seen ${days}d`);

  return flags;
}
