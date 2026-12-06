import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { SECURITY_TOOL_ICONS, toolIcon } from "../tool-icons";
import { basename } from "node:path";
import type { ReactNode } from "react";
import { extensionOf } from "../../lib/filesystem/names";
import type { Preferences } from "../../lib/prefs";
import { ManifestView } from "../dev/ManifestView";
import {
  EncryptForm,
  OpenImageForm,
  PermissionsView,
  PrivacyReportView,
  RedactForm,
  RemoveMetadataForm,
  SecretsView,
  SecureShareForm,
  SignatureView,
} from "./SecurityViews";

interface Item {
  id: string;
  title: string;
  subtitle: string;
  icon: Icon;
  section: "Share Safely" | "Protect" | "Inspect" | "Clean";
  view: () => ReactNode;
}

const SIGNABLE = new Set(["app", "pkg", "mpkg", "dmg", "dylib", "framework", "kext", "appex"]);

/** Protect, inspect and clean files before they leave your Mac. */
export function SecurityToolkit({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const one = paths.length === 1;
  const ext = extensionOf(basename(paths[0]));
  const items: Item[] = [
    {
      id: "share",
      title: "Secure Share…",
      subtitle: "Scan, clean, verify, encrypt and checksum copies",
      icon: Icon.Shield,
      section: "Share Safely",
      view: () => <SecureShareForm paths={paths} prefs={prefs} />,
    },
    {
      id: "encrypt",
      title: "Encrypt to Disk Image…",
      subtitle: "AES-256 .dmg with a password",
      icon: Icon.Lock,
      section: "Protect",
      view: () => <EncryptForm paths={paths} prefs={prefs} />,
    },
    {
      id: "permissions",
      title: "Permissions",
      subtitle: "Who can read and change; Only Me, Read-Only…",
      icon: Icon.Key,
      section: "Protect",
      view: () => <PermissionsView paths={paths} prefs={prefs} />,
    },
    {
      id: "verify",
      title: "Verify Integrity",
      subtitle: "Create or check SHA256SUMS",
      icon: Icon.CheckCircle,
      section: "Protect",
      view: () => <ManifestView paths={paths} prefs={prefs} />,
    },
    {
      id: "privacy",
      title: "Privacy Report",
      subtitle: "Location, camera, author, download source",
      icon: Icon.Eye,
      section: "Inspect",
      view: () => <PrivacyReportView paths={paths} prefs={prefs} />,
    },
    {
      id: "secrets",
      title: "Scan for Secrets",
      subtitle: "Keys, tokens, passwords, private keys",
      icon: Icon.Key,
      section: "Inspect",
      view: () => <SecretsView paths={paths} prefs={prefs} />,
    },
    {
      id: "personal",
      title: "Scan for Personal Data",
      subtitle: "Also emails, card numbers, IBANs, phone numbers",
      icon: Icon.Person,
      section: "Inspect",
      view: () => <SecretsView paths={paths} prefs={prefs} personal />,
    },
    {
      id: "clean",
      title: "Remove Metadata…",
      subtitle: "Clean copies in a new folder",
      icon: Icon.Eraser,
      section: "Clean",
      view: () => <RemoveMetadataForm paths={paths} prefs={prefs} />,
    },
    {
      id: "redact",
      title: "Redact…",
      subtitle: "Hide terms and detected data in text files and PDFs",
      icon: Icon.EyeDisabled,
      section: "Clean",
      view: () => <RedactForm paths={paths} prefs={prefs} />,
    },
  ];
  if (one && ext === "dmg") {
    items.splice(2, 0, {
      id: "open",
      title: "Open Encrypted Disk Image…",
      subtitle: "Copy its contents out with the password",
      icon: Icon.LockUnlocked,
      section: "Protect",
      view: () => <OpenImageForm path={paths[0]} prefs={prefs} />,
    });
  }
  if (one && (SIGNABLE.has(ext) || !ext)) {
    items.push({
      id: "signature",
      title: "Code Signature",
      subtitle: "Signed by, Gatekeeper, notarization",
      icon: Icon.Fingerprint,
      section: "Inspect",
      view: () => <SignatureView path={paths[0]} />,
    });
  }
  return (
    <List
      navigationTitle="Security & Privacy"
      searchBarPlaceholder={`Security & Privacy · ${one ? basename(paths[0]) : `${paths.length} items`}`}
    >
      {(["Share Safely", "Protect", "Inspect", "Clean"] as const).map((section) => (
        <List.Section key={section} title={section}>
          {items
            .filter((i) => i.section === section)
            .map((i) => (
              <List.Item
                key={i.id}
                title={i.title}
                subtitle={i.subtitle}
                icon={SECURITY_TOOL_ICONS[i.id] ? toolIcon(SECURITY_TOOL_ICONS[i.id]) : i.icon}
                actions={
                  <ActionPanel>
                    <Action.Push title={i.title.replace(/…$/, "")} icon={i.icon} target={i.view()} />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
