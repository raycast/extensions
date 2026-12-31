import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getContacts, prefs, resolveActiveTailnet } from "./api/tscli";
import { ContactEditForm } from "./components/AdminForms";
import { ErrorList } from "./components/ErrorList";
import { TailnetContacts } from "./types";

/**
 * N9 contacts-view — tailnet account/security/support contacts (read-only).
 * Source: `tscli get contacts` under `account_settings:read` (granted; shape
 * verified, docs/API-SCOPES.md). Editing contacts uses the batch-B
 * `account_settings` write scope (gated by Write Protection).
 * Privacy: contact emails are PII — rendered in memory only, never persisted
 * to LocalStorage or logs (NFR-5).
 */
const ROLES: Array<{ key: keyof TailnetContacts; title: string; icon: Icon; hint: string }> = [
  { key: "account", title: "Account", icon: Icon.Envelope, hint: "Primary account contact" },
  { key: "security", title: "Security", icon: Icon.Shield, hint: "Security notifications" },
  { key: "support", title: "Support", icon: Icon.Person, hint: "Technical support contact" },
];

export default function ContactsView() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [contacts, active] = await Promise.all([getContacts(), resolveActiveTailnet()]);
    return { contacts, active };
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Tailnet Contacts" />;

  const contacts: TailnetContacts = data?.contacts ?? {};
  const setCount = ROLES.filter((r) => (contacts[r.key]?.email ?? "").trim()).length;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter contacts…">
      <List.Section title="Tailnet contacts">
        <List.Item
          title={data?.active ?? "tscli default tailnet"}
          subtitle="Read-only (account_settings:read) · edit in the Admin Console"
          icon={Icon.Network}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Contact"
                icon={Icon.Pencil}
                target={<ContactEditForm onSaved={() => void revalidate()} />}
              />
              <Action.OpenInBrowser
                title="Open in Admin Console"
                url={prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines"}
                icon={Icon.Globe}
              />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title={`Contacts · ${setCount}/${ROLES.length} set`}>
        {ROLES.map(({ key, title, icon, hint }) => {
          const email = (contacts[key]?.email ?? "").trim();
          const needs = !!contacts[key]?.needsVerification;
          return (
            <List.Item
              key={key}
              title={email || `No ${title} contact`}
              subtitle={needs ? `${title} · ${hint} · verification pending` : `${title} · ${hint}`}
              icon={needs ? Icon.ExclamationMark : icon}
              actions={
                <ActionPanel>
                  {email && <Action.CopyToClipboard title="Copy Email" content={email} icon={Icon.Clipboard} />}
                  <Action.OpenInBrowser
                    title="Open in Admin Console"
                    url={prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines"}
                    icon={Icon.Globe}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
