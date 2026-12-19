import { Detail } from "@raycast/api";
import type { BalanceState } from "../hooks/use-account-balance";
import type { RequestSummary, SessionStats } from "../lib/conversation";
import { usageRows } from "../lib/usage-presentation";

function BalanceLabels({ state }: { state: BalanceState }) {
  if (state.status === "ready") {
    const { balances, available } = state.balance;
    return (
      <>
        {balances.length ? (
          balances.map(({ currency, amount }) => (
            <Detail.Metadata.Label
              key={currency}
              title={
                balances.length > 1
                  ? `Balance · ${currency}`
                  : "Active account balance"
              }
              text={`${currency} ${amount}`}
            />
          ))
        ) : (
          <Detail.Metadata.Label
            title="Active account balance"
            text="Unavailable"
          />
        )}
        {!available && (
          <Detail.Metadata.Label
            title="Account status"
            text="Cannot make API requests"
          />
        )}
      </>
    );
  }
  const text = {
    unsupported: "Not supported",
    "missing-key": "API key required",
    loading: "Refreshing…",
    error: "Unavailable",
  }[state.status];
  return <Detail.Metadata.Label title="Active account balance" text={text} />;
}

export function ChatMetadata({
  request,
  activeModel,
  stats,
  balance,
}: {
  request?: RequestSummary;
  activeModel: string;
  stats: SessionStats;
  balance: BalanceState;
}) {
  const { requestRows, sessionRows } = usageRows(request, stats);
  return (
    <Detail.Metadata>
      {requestRows.map((row) => (
        <Detail.Metadata.Label key={row.title} {...row} />
      ))}
      <Detail.Metadata.Separator />
      {request && request.model !== activeModel && (
        <Detail.Metadata.Label title="Next model" text={activeModel} />
      )}
      <BalanceLabels state={balance} />
      <Detail.Metadata.Separator />
      {sessionRows.map((row) => (
        <Detail.Metadata.Label key={row.title} {...row} />
      ))}
    </Detail.Metadata>
  );
}
