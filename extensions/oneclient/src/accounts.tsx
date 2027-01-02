import { Action, ActionPanel, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { CliError, oneclient } from "./cli";
import { Account } from "./redact";
import { shortcut } from "./shortcuts";

export function parseAccounts(text: string): Account[] {
  const rows = text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => line.split(/\s{2,}/));
  const accounts = rows.filter(([, , id]) => /^[0-9a-f-]{36}$/i.test(id));
  if (rows.length && !accounts.length && !text.startsWith("No accounts")) throw new CliError("mismatch");
  return accounts.map(([name, , id]) => ({
    name: name.replace(/ \(default\)$/, ""),
    id,
    isDefault: name.endsWith(" (default)"),
  }));
}

export async function getAccounts() {
  return parseAccounts(await oneclient("account", "list"));
}

export function LaunchAs({ onLaunch }: { onLaunch: (account: Account) => void }) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    try {
      setAccounts(await getAccounts());
    } catch (error) {
      setFailed(true);
      await showFailureToast(error, { title: "Could not load accounts" });
    }
  };
  return (
    <ActionPanel.Submenu
      title="Launch as…"
      icon={Icon.Person}
      shortcut={shortcut("l")}
      isLoading={!accounts && !failed}
      onOpen={load}
    >
      {failed && <Action title="Could Not Load Accounts" icon={Icon.Warning} />}
      {accounts?.length === 0 && <Action title="No Accounts" icon={Icon.Person} />}
      {accounts?.map((account) => (
        <Action
          key={account.id}
          title={account.name}
          icon={account.isDefault ? Icon.CheckCircle : Icon.Circle}
          onAction={() => onLaunch(account)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}
