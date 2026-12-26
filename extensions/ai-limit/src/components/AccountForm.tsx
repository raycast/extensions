import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { PROVIDER_META, PROVIDER_ORDER, type Account, type ProviderId } from "../types";
import { saveAccount } from "../utils/cache";
import { findClaudeToken, findCodexCredentials, findCursorToken, findGitHubToken } from "../utils/credentials";

interface AccountFormProps {
  /** Provider preselected when adding an account. */
  providerId?: ProviderId;
  /** Account being edited. */
  existing?: Account;
  onSaved: () => void | Promise<void>;
}

const TOKEN_TITLES: Record<ProviderId, string> = {
  claude: "Claude OAuth Token",
  codex: "Codex / ChatGPT Access Token",
  cursor: "Cursor Token / Session Cookie",
  copilot: "GitHub Token",
  antigravity: "",
  openrouter: "OpenRouter API Key",
};

function supportsLocalImport(id: ProviderId): boolean {
  return id === "claude" || id === "codex" || id === "cursor" || id === "copilot";
}

async function importLocalLogin(id: ProviderId): Promise<{ token?: string; accountId?: string }> {
  switch (id) {
    case "claude":
      return { token: await findClaudeToken() };
    case "codex": {
      const creds = findCodexCredentials();
      return { token: creds?.accessToken, accountId: creds?.accountId };
    }
    case "cursor":
      return { token: await findCursorToken() };
    case "copilot":
      return { token: await findGitHubToken() };
    default:
      return {};
  }
}

export function AccountForm({ providerId, existing, onSaved }: AccountFormProps) {
  const { pop } = useNavigation();
  const [provider, setProviderState] = useState<ProviderId>(existing?.providerId ?? providerId ?? "claude");
  const [label, setLabel] = useState(existing?.label ?? "");
  const [token, setToken] = useState(existing?.token ?? "");
  const [accountId, setAccountId] = useState(existing?.accountId ?? "");
  const [importLocal, setImportLocal] = useState(false);
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);

  // Credentials belong to one provider: never carry them over when the provider changes.
  function setProvider(next: ProviderId) {
    if (next === provider) return;
    setProviderState(next);
    setToken("");
    setAccountId("");
    setImportLocal(false);
  }

  const meta = PROVIDER_META[provider];
  const needsToken = provider !== "antigravity";

  async function handleSubmit() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      await showToast({ style: Toast.Style.Failure, title: "Enter an account name", message: "e.g. Work, Personal" });
      return;
    }

    let finalToken = token.trim();
    let finalAccountId = accountId.trim();

    if (needsToken && importLocal && supportsLocalImport(provider)) {
      const local = await importLocalLogin(provider);
      if (!local.token) {
        await showToast({
          style: Toast.Style.Failure,
          title: "No local login found",
          message: `Sign in to ${meta.shortName} first, or paste a token instead.`,
        });
        return;
      }
      finalToken = local.token;
      finalAccountId = local.accountId ?? finalAccountId;
    }

    if (needsToken && !finalToken) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Token required",
        message: "Paste a token or import the current local login.",
      });
      return;
    }

    const account: Account = {
      key: existing?.key ?? `${provider}:${Date.now().toString(36)}`,
      providerId: provider,
      label: trimmedLabel,
      token: needsToken ? finalToken : undefined,
      accountId: provider === "codex" && finalAccountId ? finalAccountId : undefined,
      enabled,
    };

    await saveAccount(account);
    await showToast({
      style: Toast.Style.Success,
      title: existing ? `Updated ${meta.shortName} account` : `Added ${meta.shortName} account`,
      message: trimmedLabel,
    });
    await onSaved();
    pop();
  }

  return (
    <Form
      navigationTitle={existing ? `Edit Account — ${meta.name}` : "Add Account"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={existing ? "Save Account" : "Add Account"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="provider"
        title="Provider"
        value={provider}
        onChange={(v) => setProvider(v as ProviderId)}
        info={existing ? "The provider of an existing account cannot be changed." : undefined}
      >
        {PROVIDER_ORDER.filter((id) => !existing || id === existing.providerId).map((id) => (
          <Form.Dropdown.Item key={id} value={id} title={PROVIDER_META[id].name} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="label"
        title="Account Name"
        placeholder="Work, Personal, Team…"
        value={label}
        onChange={setLabel}
      />
      {needsToken ? (
        <>
          {supportsLocalImport(provider) ? (
            <Form.Checkbox
              id="importLocal"
              title="Local Login"
              label={`Import the ${meta.shortName} account that is signed in on this machine right now`}
              value={importLocal}
              onChange={setImportLocal}
              info="Sign in as the account you want in the provider's CLI/app, then add it here. Then switch accounts and add the next one. OAuth tokens can expire; re-import (or paste a long-lived token) if it stops working."
            />
          ) : null}
          {importLocal ? null : (
            <Form.PasswordField id="token" title={TOKEN_TITLES[provider]} value={token} onChange={setToken} />
          )}
          {provider === "codex" && !importLocal ? (
            <Form.TextField
              id="accountId"
              title="ChatGPT Account ID"
              placeholder="Optional"
              value={accountId}
              onChange={setAccountId}
            />
          ) : null}
        </>
      ) : (
        <Form.Description text="Antigravity has no per-account usage API. This account is tracked with a manual limit (Set Manual Limit in the dashboard)." />
      )}
      <Form.Checkbox id="enabled" title="Status" label="Enabled" value={enabled} onChange={setEnabled} />
    </Form>
  );
}
