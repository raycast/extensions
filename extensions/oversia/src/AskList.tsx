import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Ask, listAsks, money, when } from "./oversia";

function badge(a: Ask): List.Item.Accessory {
  if (a.answered_by === "yes") return { tag: { value: "Yes", color: Color.Green } };
  if (a.answered_by === "no") return { tag: { value: "No", color: Color.Red } };
  return { tag: { value: "Waiting", color: Color.Orange } };
}

/** Shared list for waiting and answered asks. Answering always happens in Oversia, never in Raycast. */
export function AskList(props: { status: "waiting" | "answered"; empty: string }) {
  const { data, isLoading, revalidate } = usePromise(listAsks, [props.status]);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search asks">
      <List.EmptyView icon={Icon.CheckCircle} title={props.empty} />
      {(data ?? []).map((a) => (
        <List.Item
          key={a.id}
          icon={props.status === "waiting" ? Icon.Clock : Icon.Receipt}
          title={a.what ?? "Ask"}
          subtitle={[money(a), a.merchant && a.merchant !== "Not given" ? a.merchant : undefined]
            .filter(Boolean)
            .join(" · ")}
          keywords={[a.merchant ?? "", a.system ?? "", a.kind ?? ""]}
          accessories={[{ text: when(props.status === "waiting" ? a.created_at : a.answered_at) }, badge(a)]}
          actions={
            <ActionPanel>
              {props.status === "waiting" && a.answer_url && (
                <Action.OpenInBrowser title="Answer in Oversia" url={a.answer_url} icon={Icon.CheckCircle} />
              )}
              {a.receipt_url && <Action.OpenInBrowser title="Open Receipt" url={a.receipt_url} icon={Icon.Receipt} />}
              <Action.CopyToClipboard title="Copy Ask ID" content={a.id} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
