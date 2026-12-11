import { LaunchProps } from "@raycast/api";
import StatementView from "./components/statement/StatementView";

/** `accountId` opens the statement on that account, e.g. from the "Balances" widget. */
export default function Command(props: LaunchProps<{ launchContext?: { accountId?: string } }>) {
  return <StatementView initialAccountId={props.launchContext?.accountId} />;
}
