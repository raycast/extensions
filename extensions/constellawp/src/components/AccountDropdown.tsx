import { Icon, List } from "@raycast/api";
import type { Account } from "../accounts";

interface Props {
  accounts: Account[];
  value: string | undefined;
  onChange: (accountId: string) => void;
}

/** Account switcher in the search bar, hidden with fewer than two accounts. */
export default function AccountDropdown({ accounts, value, onChange }: Props) {
  if (accounts.length < 2) return null;

  return (
    <List.Dropdown tooltip="Select Account" value={value} onChange={onChange}>
      {accounts.map((account) => (
        <List.Dropdown.Item
          key={account.id}
          title={account.name}
          value={account.id}
          icon={account.needsReconnect || account.problem ? Icon.ExclamationMark : Icon.Building}
        />
      ))}
    </List.Dropdown>
  );
}
