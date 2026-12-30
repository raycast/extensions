import { Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getAccounts } from "../bridge/mail";

const ALL = "all";

export function AccountDropdown({ onChange }: { onChange: (account?: string) => void }) {
  const { data: accounts } = usePromise(getAccounts, []);
  return (
    <List.Dropdown tooltip="Account" onChange={(value) => onChange(value === ALL ? undefined : value)}>
      <List.Dropdown.Item title="All Accounts" value={ALL} icon={Icon.Tray} />
      {accounts && accounts.length > 1 && (
        <List.Dropdown.Section>
          {accounts.map((account) => (
            <List.Dropdown.Item
              key={account.account_id}
              title={account.name === account.email ? account.email : `${account.name} · ${account.email}`}
              keywords={[account.email, account.key ?? ""]}
              value={account.account_id}
              icon={Icon.Person}
            />
          ))}
        </List.Dropdown.Section>
      )}
    </List.Dropdown>
  );
}
