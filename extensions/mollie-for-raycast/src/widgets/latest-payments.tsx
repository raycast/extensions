import { Action, ActionPanel, Icon, launchCommand, LaunchType, open, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { formatAmount, formatWhen, methodIcon, methodName } from "../format";
import { list, Payment, signIn, useWidget } from "../mollie";

export default function LatestPayments() {
  const { data, isLoading, error, revalidate } = useWidget(
    "latest-payments",
    async () => (await list<Payment>("/payments")).items,
  );
  const payments = data?.signedIn
    ? data.data
        .filter((p) => p.paidAt)
        .sort((a, b) => b.paidAt!.localeCompare(a.paidAt!))
        .slice(0, 12)
    : [];

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {data?.signedIn === false ? (
            <Action
              title="Sign in to Mollie"
              icon={Icon.Person}
              onAction={() => signIn().then(revalidate, (e) => showFailureToast(e, { title: "Couldn't sign in" }))}
            />
          ) : (
            <Action
              title="Search Payments"
              icon={Icon.MagnifyingGlass}
              onAction={() => launchCommand({ name: "payments-list", type: LaunchType.UserInitiated })}
            />
          )}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          data?.signedIn === false ? "Sign in to Mollie" : error && !data ? "Couldn't reach Mollie" : "No payments yet"
        }
      />
      {payments.map((payment) => (
        <Widget.List.Item
          key={payment.id}
          id={payment.id}
          icon={{ value: methodIcon(payment.method), tooltip: methodName(payment.method) }}
          title={formatAmount(payment.amount)}
          subtitle={payment.description}
          accessories={[{ text: formatWhen(payment.paidAt!) }]}
          actions={
            <ActionPanel>
              <Action title="Open in Mollie Dashboard" onAction={() => open(payment._links.dashboard.href)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
