import { Action, ActionPanel, Color, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callTool, tag } from "./api";
import { ErrorEmpty } from "./error-view";

type Airdrops = {
  airdrops: {
    project: string;
    token?: string;
    status: string;
    date_utc?: string;
    eligibility?: string;
    official_source?: string;
    page: string;
  }[];
};

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() => callTool<Airdrops>("get_airdrops"));
  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Filter airdrops">
      {error && !data ? <ErrorEmpty error={error} retry={revalidate} /> : null}
      {(data?.airdrops || []).map((a) => (
        <List.Item
          key={a.project + a.status}
          title={a.project}
          subtitle={a.token}
          accessories={[
            {
              tag: {
                value: a.status.replace(/_/g, " "),
                color: a.status === "claim_open" ? Color.Green : Color.SecondaryText,
              },
            },
          ]}
          detail={
            <List.Item.Detail
              markdown={`## ${a.project}${a.token ? ` (${a.token})` : ""}\n\n${a.date_utc ? `**Key date:** ${new Date(a.date_utc).toUTCString()}\n\n` : ""}${a.eligibility || ""}`}
            />
          }
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Airdrop Page" url={tag(a.page, "airdrops")} />
              {a.official_source ? <Action.OpenInBrowser title="Open Official Source" url={a.official_source} /> : null}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
