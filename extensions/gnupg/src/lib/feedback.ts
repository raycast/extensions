import { confirmAlert, showToast, Toast } from "@raycast/api";
import { GpgError } from "./gpg";

export function failureToast(error: unknown, title = "GnuPG failed") {
  const message = error instanceof Error ? error.message : String(error);
  showToast({ style: Toast.Style.Failure, title, message });
}

export function successToast(title: string, message?: string) {
  showToast({ style: Toast.Style.Success, title, message });
}

/**
 * OpenPGP refuses to encrypt to a key without a trusted certification. Rather
 * than always passing --trust-model always, ask once, explicitly.
 */
export async function confirmUntrustedKey(error: unknown): Promise<boolean> {
  if (!(error instanceof GpgError) || !error.isUntrustedKey) return false;

  return confirmAlert({
    icon: { source: "icon.png" },
    title: "Encrypt to an untrusted key?",
    message:
      "GnuPG cannot verify that this key belongs to the person it claims. Encrypting is safe against eavesdroppers, but not against a key that was substituted by an attacker.",
    primaryAction: { title: "Encrypt Anyway" },
    dismissAction: { title: "Cancel" },
  });
}
