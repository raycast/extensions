import { Action, ActionPanel, Form, getApplications, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { act, call } from "./lib";

export type Rule = {
  id: string;
  enabled: boolean;
  from?: { bundleId?: string; name?: string } | null;
  when?: { kind?: string; host?: string; pattern?: string; text?: string };
  profileId: string;
  groupKey?: string;
  open?: string;
};
export type Rules = {
  rules: Rule[];
  fallback?: unknown;
  profiles: { id: string; name: string; groups: { key: string; name: string }[] }[];
};

const LAST = "__last__";
const NONE = "__none__";
const ANY = "__any__";

export function RuleForm({ rule, rules, onDone }: { rule?: Rule; rules: Rules; onDone: () => void }) {
  const { pop } = useNavigation();
  const [profile, setProfile] = useState(rule?.profileId ?? LAST);
  const [kind, setKind] = useState(rule?.when?.kind ?? "any");
  const [open, setOpen] = useState(rule?.open ?? "tab");
  const { data: apps, isLoading } = usePromise(async () => {
    const list = await getApplications();
    return list.filter((a) => a.bundleId).sort((a, b) => a.name.localeCompare(b.name));
  });
  const [appId, setAppId] = useState(rule?.from?.bundleId ?? rule?.from?.name ?? ANY);
  const known = apps?.some((a) => a.bundleId === appId) ?? false;
  const groups = rules.profiles.find((p) => p.id === profile)?.groups ?? [];

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={rule ? "Edit Rule" : "New Air Traffic Rule"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={rule ? "Save Rule" : "Add Rule"}
            onSubmit={async (v: Record<string, string | boolean>) => {
              const app = apps?.find((a) => a.bundleId === appId);
              const from =
                appId === ANY
                  ? null
                  : app
                    ? { name: app.name, bundleId: app.bundleId }
                    : {
                        name: rule?.from?.name ?? appId,
                        ...(rule?.from?.bundleId ? { bundleId: rule.from.bundleId } : {}),
                      };
              const when: Record<string, string> = { kind };
              if (kind === "site") when.host = String(v.value);
              if (kind === "pattern") when.pattern = String(v.value);
              if (kind === "contains" || kind === "equals") when.text = String(v.value);
              const params: Record<string, unknown> = {
                from,
                when,
                profile: profile === LAST ? null : profile,
                open,
                group: open === "tab" && v.group && v.group !== NONE ? v.group : null,
                enabled: v.enabled,
              };
              if (rule) params.id = rule.id;
              let ok = false;
              await act(rule ? "Save rule" : "Add rule", async () => {
                await call(rule ? "airTraffic.updateRule" : "airTraffic.addRule", params);
                ok = true;
              });
              if (ok) {
                onDone();
                pop();
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="app" title="From App" value={appId} onChange={setAppId}>
        <Form.Dropdown.Item value={ANY} title="Any app" />
        {!known && appId !== ANY && <Form.Dropdown.Item value={appId} title={rule?.from?.name ?? appId} />}
        {(apps ?? []).map((a) => (
          <Form.Dropdown.Item key={a.bundleId} value={a.bundleId!} title={a.name} icon={{ fileIcon: a.path }} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="kind" title="Links" value={kind} onChange={setKind}>
        <Form.Dropdown.Item value="any" title="Any link" />
        <Form.Dropdown.Item value="site" title="Site (host)" />
        <Form.Dropdown.Item value="pattern" title="Match pattern" />
        <Form.Dropdown.Item value="contains" title="Contains text" />
        <Form.Dropdown.Item value="equals" title="Equals text" />
      </Form.Dropdown>
      {kind !== "any" && (
        <Form.TextField
          id="value"
          title={kind === "site" ? "Host" : kind === "pattern" ? "Pattern" : "Text"}
          placeholder={kind === "site" ? "example.com" : kind === "pattern" ? "*github*" : "text"}
          defaultValue={rule?.when?.host ?? rule?.when?.pattern ?? rule?.when?.text}
        />
      )}
      <Form.Dropdown id="profile" title="Profile" value={profile} onChange={setProfile}>
        <Form.Dropdown.Item value={LAST} title="Last used" />
        {rules.profiles.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={p.name} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="open" title="Open as" value={open} onChange={setOpen}>
        <Form.Dropdown.Item value="tab" title="Tab" />
        <Form.Dropdown.Item value="window" title="New window" />
        <Form.Dropdown.Item value="littleArdia" title="Little Ardia" />
      </Form.Dropdown>
      {open === "tab" && groups.length > 0 && (
        <Form.Dropdown id="group" title="Group" defaultValue={rule?.groupKey ?? NONE}>
          <Form.Dropdown.Item value={NONE} title="No group" />
          {groups.map((g) => (
            <Form.Dropdown.Item key={g.key} value={g.key} title={g.name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.Checkbox id="enabled" label="Enabled" defaultValue={rule?.enabled ?? true} />
    </Form>
  );
}

export function FallbackForm({ rules, onDone }: { rules: Rules; onDone: () => void }) {
  const { pop } = useNavigation();
  const [open, setOpen] = useState("tab");
  return (
    <Form
      navigationTitle="Everything Else"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={async (v: { profile: string }) => {
              let ok = false;
              await act("Set fallback", async () => {
                await call("airTraffic.setFallback", {
                  open: open === "clear" ? null : open,
                  profile: v.profile === LAST ? null : v.profile,
                });
                ok = true;
              });
              if (ok) {
                onDone();
                pop();
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="open" title="Open as" value={open} onChange={setOpen}>
        <Form.Dropdown.Item value="tab" title="Tab" />
        <Form.Dropdown.Item value="window" title="New window" />
        <Form.Dropdown.Item value="littleArdia" title="Little Ardia" />
        <Form.Dropdown.Item value="clear" title="Ardia's usual choice (clear)" />
      </Form.Dropdown>
      <Form.Dropdown id="profile" title="Profile" defaultValue={LAST}>
        <Form.Dropdown.Item value={LAST} title="Last used" />
        {rules.profiles.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={p.name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
