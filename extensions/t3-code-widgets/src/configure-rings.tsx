import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { memo, useMemo, useState } from "react";
import { providerRows } from "./model";
import { providerIcon } from "./presentation";
import {
  accountLabels,
  bindAccounts,
  defaults,
  providerKey,
  providerName,
  ProviderRow,
  rememberAccounts,
  RingSettings,
  selectedRows,
  UsagePool,
} from "./provider-rings";

import { saveSettings, useRingSettings } from "./ring-settings";
import { useActivity } from "./use-activity";

type AccountOption = ProviderRow & { identity: string };
const emptyPool: UsagePool = { name: "", accounts: [] };

function PoolFields({
  index,
  pool,
  options,
  missing,
  update,
}: {
  index: number;
  pool: UsagePool;
  options: { id: string; driver: string; title: string }[];
  missing: string[];
  update: (change: Partial<UsagePool>) => void;
}) {
  return (
    <>
      <Form.TextField
        id={"poolName" + index}
        title={"Pool " + (index + 1)}
        placeholder="Name, e.g. Claude Max"
        value={pool.name}
        onChange={(name) => update({ name })}
      />
      <Form.TagPicker
        id={"poolMembers" + index}
        title="Members"
        placeholder="Select accounts"
        value={pool.accounts}
        onChange={(accounts) => update({ accounts })}
      >
        {options.map((o) => (
          <Form.TagPicker.Item key={o.id} value={o.id} title={o.title} icon={providerIcon(o.driver)} />
        ))}
        {missing.map((id, i) => (
          <Form.TagPicker.Item
            key={id}
            value={id}
            title={"Offline or filtered account " + (i + 1)}
            icon={Icon.Circle}
          />
        ))}
      </Form.TagPicker>
    </>
  );
}

// Display, provider and grouping choices live in each Provider Usage widget's settings.
// Pools and plan weights list the user's accounts, which widget settings can't.
function Editor({ rows, initial, loading }: { rows: AccountOption[]; initial: RingSettings; loading: boolean }) {
  const [providers, setProviders] = useState(initial.providers);
  const [pools, setPools] = useState(initial.pools);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const options = useMemo(
    () => [...new Set([...rows.map(providerKey), ...initial.providers])].sort(),
    [rows, initial.providers],
  );
  // Typing re-renders the form on every keystroke. Keep derived rows until their inputs change.
  const selected = useMemo(() => selectedRows(rows, providers), [rows, providers]);
  const labels = useMemo(() => accountLabels(selected), [selected]);

  const poolFields =
    pools.length < 6 && (!pools.length || pools[pools.length - 1].accounts.length) ? [...pools, emptyPool] : pools;
  function updatePool(index: number, change: Partial<UsagePool>) {
    setPools((current) => {
      const next = [...current];
      next[index] = { ...(current[index] ?? emptyPool), ...change };
      return next;
    });
  }
  function accountTitle(row: AccountOption) {
    return labels.get(row.id) + " · " + (row.identity || row.machine);
  }

  async function save() {
    const overrides = { ...initial.weights };
    for (const row of selected) {
      const raw = weights[row.id];
      if (raw === undefined) continue;
      if (!raw.trim()) delete overrides[row.id];
      else if (!Number.isFinite(Number(raw)) || Number(raw) <= 0 || Number(raw) > 1000000) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Enter a positive weight up to 1,000,000",
          message: labels.get(row.id),
        });
        return;
      } else overrides[row.id] = Number(raw);
    }
    const named = pools.filter((p) => p.accounts.length).map((p) => ({ ...p, name: p.name.trim() }));
    if (named.some((p) => !p.name)) {
      await showToast({ style: Toast.Style.Failure, title: "Name each pool that has accounts" });
      return;
    }
    await saveSettings(rememberAccounts(rows, { ...initial, providers, weights: overrides, pools: named }));
    await showToast({ style: Toast.Style.Success, title: "Providers and pools saved" });
    await popToRoot();
  }
  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Providers and Pools" onSubmit={save} />
          <Action
            title="Show All Providers and Clear Pools"
            icon={Icon.ArrowCounterClockwise}
            onAction={async () => {
              await saveSettings({
                ...initial,
                providers: defaults.providers,
                pools: defaults.pools,
                weights: defaults.weights,
                accountRefs: {},
              });
              await showToast({ style: Toast.Style.Success, title: "Providers, pools and weights reset" });
              await popToRoot();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TagPicker
        id="providers"
        title="Providers"
        placeholder="All providers"
        info="Provider Usage widgets show only these providers. Leave empty to show every provider."
        value={providers}
        onChange={setProviders}
      >
        {options.map((key) => (
          <Form.TagPicker.Item key={key} value={key} title={providerName(key)} icon={providerIcon(key)} />
        ))}
      </Form.TagPicker>
      <Form.Separator />
      <Form.Description
        title="Custom pools"
        text="Used by Provider Usage widgets whose Accounts setting is Custom Pools. Name a pool and select its members to add another. Other accounts stay separate. Clear all members to remove a pool. Display, account grouping and colors are in each widget's settings."
      />
      {poolFields.map((pool, index) => {
        const taken = new Set(pools.flatMap((p, i) => (i === index ? [] : p.accounts)));
        const visible = selected.filter((row) => !taken.has(row.id));
        const shown = new Set(visible.map((row) => row.id));
        const missing = pool.accounts.filter((id) => !shown.has(id));
        return (
          <PoolFields
            key={index}
            index={index}
            pool={pool}
            options={visible.map((row) => ({ id: row.id, driver: row.driver, title: accountTitle(row) }))}
            missing={missing}
            update={(change) => updatePool(index, change)}
          />
        );
      })}
      <Form.Separator />
      <Form.Description
        title="Plan weights"
        text="Used when a widget combines accounts with Weight by Subscription. Use 1 for a standard subscription and 5 for five times the quota. Leave blank to use the detected multiplier or 1 when unknown."
      />
      {selected.map((row) => (
        <Form.TextField
          key={row.id}
          id={"weight-" + row.id}
          title={labels.get(row.id)}
          info={accountTitle(row)}
          placeholder={"Automatic · " + row.multiplier + "×"}
          value={weights[row.id] ?? initial.weights[row.id]?.toString() ?? ""}
          onChange={(v) => setWeights((prev) => ({ ...prev, [row.id]: v }))}
        />
      ))}
    </Form>
  );
}

// Quota and thread updates don't change the editor. Keep its fields stable
// while typing, even when another account starts working.
const StableEditor = memo(
  Editor,
  (a, b) =>
    a.initial === b.initial &&
    a.loading === b.loading &&
    a.rows.length === b.rows.length &&
    a.rows.every((row, i) => {
      const next = b.rows[i];
      return (
        row.id === next.id &&
        row.references.join() === next.references.join() &&
        row.identity === next.identity &&
        row.driver === next.driver &&
        row.name === next.name &&
        row.machine === next.machine &&
        row.multiplier === next.multiplier
      );
    }),
);

export default function ConfigureUsage() {
  const initial = useRingSettings();
  const { machines, loading } = useActivity("providers");
  const identities = new Map<string, string>();
  const rows = providerRows(machines, identities)
    .map((row) => ({ ...row, identity: identities.get(row.id) ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return initial ? (
    <StableEditor initial={initial} rows={bindAccounts(rows, initial)} loading={loading} />
  ) : (
    <Form isLoading />
  );
}
