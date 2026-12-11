import { Icon } from "@raycast/api";
import type { FileAction } from "../file-action-types";
import { SecurityToolkit } from "./SecurityToolkit";
import { EncryptForm, SecretsView, SecureShareForm } from "./SecurityViews";

/** Security actions for File Actions and Home. */
export function securityFileActions(): FileAction[] {
  return [
    {
      id: "security-toolkit",
      section: "File Management",
      title: "Security & Privacy…",
      icon: Icon.Shield,
      keywords: ["privacy", "secure", "metadata", "redact", "permissions", "signature"],
      view: (p, prefs) => <SecurityToolkit paths={p} prefs={prefs} />,
    },
    {
      id: "secure-share",
      section: "File Management",
      title: "Secure Share…",
      icon: Icon.Shield,
      keywords: ["share", "send", "sanitize", "clean"],
      view: (p, prefs) => <SecureShareForm paths={p} prefs={prefs} />,
    },
    {
      id: "encrypt",
      section: "Convert & Compress",
      title: "Encrypt to Disk Image…",
      icon: Icon.Lock,
      keywords: ["password", "protect", "dmg", "aes"],
      view: (p, prefs) => <EncryptForm paths={p} prefs={prefs} />,
    },
    {
      id: "scan-secrets",
      section: "Developer Tools",
      title: "Scan for Secrets",
      icon: Icon.Key,
      keywords: ["api key", "token", "password", "leak", "credentials"],
      view: (p, prefs) => <SecretsView paths={p} prefs={prefs} />,
    },
  ];
}
