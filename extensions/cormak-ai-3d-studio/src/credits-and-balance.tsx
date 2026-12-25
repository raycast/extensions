import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { ModelList } from "./models";
import { AccountActions, Refresh, Session } from "./session";

export default function Command() {
  return (
    <Session>
      {(account, refresh, signOut) => (
        <Detail
          markdown={[
            "# Credits & Balance",
            `**${account.credits.toLocaleString()} AI credits total**`,
            `${account.purchased_credits.toLocaleString()} purchased credits`,
            "Raycast generation uses verified purchased credits. Review a preset’s quote to check the price and whether your balance covers it.",
            "After buying credits in Cormak, return here and refresh.",
          ].join("\n\n")}
          actions={
            <ActionPanel>
              <Refresh onAction={refresh} />
              <AccountActions />
              <Action.Push
                title="View Generation Charges"
                icon={Icon.List}
                target={
                  <ModelList charges navigationTitle="Generation Charges" />
                }
              />
              <Action title="Sign out" icon={Icon.Logout} onAction={signOut} />
            </ActionPanel>
          }
        />
      )}
    </Session>
  );
}
