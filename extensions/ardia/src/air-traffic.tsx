import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  getApplications,
  Icon,
  List,
  confirmAlert,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, call } from "./lib";
import { FallbackForm, RuleForm } from "./rule-form";

type Rule = {
  id: string;
  enabled: boolean;
  from?: { bundleId?: string; name?: string } | null;
  when?: { kind?: string; [k: string]: unknown };
  profileId: string;
  groupKey?: string;
  open?: string;
};
type Rules = { rules: Rule[]; profiles: { id: string; name: string; groups: { key: string; name: string }[] }[] };

function TestForm() {
  const { pop } = useNavigation();
  const { data: apps, isLoading } = useCachedPromise(async () => (await getApplications()).filter((a) => a.bundleId));
  const app = (id: string) => {
    const a = apps?.find((x) => x.bundleId === id);
    return a ? { name: a.name, bundleId: a.bundleId } : undefined;
  };
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Test"
            onSubmit={async (v: { url: string; from: string }) => {
              let ok = false;
              await act("Test URL", async () => {
                ok = true;
                const r = await call("airTraffic.test", { url: v.url, ...(app(v.from) ? { from: app(v.from) } : {}) });
                await import("@raycast/api").then(({ showToast, Toast }) =>
                  showToast({
                    style: Toast.Style.Success,
                    title: `→ ${r.profileName ?? "last used"}${r.groupName ? ` / ${r.groupName}` : ""}`,
                    message: r.dropped ? "dropped" : r.open,
                  }),
                );
              });
              if (ok) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="url" title="URL" placeholder="https://teams.microsoft.com/…" />
      <Form.Dropdown id="from" title="From App">
        <Form.Dropdown.Item value="" title="Any app" />
        {(apps ?? []).map((a) => (
          <Form.Dropdown.Item key={a.bundleId} value={a.bundleId!} title={a.name} icon={{ fileIcon: a.path }} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => call<Rules>("airTraffic.rules"));
  const profileName = (id: string) => data?.profiles.find((p) => p.id === id)?.name ?? id;
  const groupName = (r: Rule) =>
    data?.profiles.find((p) => p.id === r.profileId)?.groups.find((g) => g.key === r.groupKey)?.name;
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Air Traffic rules"
      actions={
        <ActionPanel>
          <Action.Push
            title="New Rule…"
            icon={Icon.Plus}
            target={data && <RuleForm rules={data} onDone={revalidate} />}
          />
          <Action.Push
            title="Set Everything Else…"
            icon={Icon.Globe}
            target={data && <FallbackForm rules={data} onDone={revalidate} />}
          />
        </ActionPanel>
      }
    >
      {(data?.rules ?? []).map((r, i) => (
        <List.Item
          key={r.id}
          icon={{ source: Icon.Airplane, tintColor: r.enabled ? Color.Green : Color.SecondaryText }}
          title={r.from?.name ?? "Any app"}
          subtitle={`${r.when?.kind ?? "any"} → ${profileName(r.profileId)}${groupName(r) ? ` / ${groupName(r)}` : ""}`}
          accessories={[{ text: r.open }]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Rule…"
                icon={Icon.Pencil}
                target={data && <RuleForm rule={r} rules={data} onDone={revalidate} />}
              />
              <Action.Push
                title="New Rule…"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={data && <RuleForm rules={data} onDone={revalidate} />}
              />
              <Action.Push
                title="Set Everything Else…"
                icon={Icon.Globe}
                target={data && <FallbackForm rules={data} onDone={revalidate} />}
              />
              <Action
                title={r.enabled ? "Disable" : "Enable"}
                onAction={() =>
                  act("Update rule", () => call("airTraffic.updateRule", { id: r.id, enabled: !r.enabled }), revalidate)
                }
              />
              <Action.Push title="Test URL…" icon={Icon.MagnifyingGlass} target={<TestForm />} />
              <Action
                title="Move up"
                icon={Icon.ArrowUp}
                onAction={() =>
                  act(
                    "Move rule",
                    () => call("airTraffic.moveRule", { id: r.id, index: Math.max(0, i - 1) }),
                    revalidate,
                  )
                }
              />
              <Action
                title="Move Down"
                icon={Icon.ArrowDown}
                onAction={() =>
                  act("Move rule", () => call("airTraffic.moveRule", { id: r.id, index: i + 1 }), revalidate)
                }
              />
              <Action
                title="Remove Rule"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: "Remove rule?",
                      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    act("Remove rule", () => call("airTraffic.removeRule", { id: r.id }), revalidate);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
