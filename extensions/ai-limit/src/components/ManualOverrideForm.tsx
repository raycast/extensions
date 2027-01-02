import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { PROVIDER_META, type ManualOverride, type ProviderId } from "../types";
import { deleteManualOverride, saveManualOverride } from "../utils/cache";

interface ManualOverrideFormProps {
  providerId: ProviderId;
  /** Account the limit belongs to (defaults to the provider's default account). */
  accountKey?: string;
  accountLabel?: string;
  existing?: ManualOverride;
  onSaved: () => void | Promise<void>;
}

export function ManualOverrideForm({
  providerId,
  accountKey = providerId,
  accountLabel,
  existing,
  onSaved,
}: ManualOverrideFormProps) {
  const { pop } = useNavigation();
  const meta = PROVIDER_META[providerId];
  const isOpenRouter = providerId === "openrouter";

  const [plan, setPlan] = useState(existing?.plan ?? "");
  const [primaryLabel, setPrimaryLabel] = useState(existing?.primaryLabel ?? (isOpenRouter ? "Balance" : "5h"));
  const [primaryUsed, setPrimaryUsed] = useState(
    existing?.primaryUsedPercent !== undefined ? String(existing.primaryUsedPercent) : "",
  );
  const [primaryResetsAt, setPrimaryResetsAt] = useState(existing?.primaryResetsAt ?? "");
  const [secondaryLabel, setSecondaryLabel] = useState(existing?.secondaryLabel ?? "7d");
  const [secondaryUsed, setSecondaryUsed] = useState(
    existing?.secondaryUsedPercent !== undefined ? String(existing.secondaryUsedPercent) : "",
  );
  const [secondaryResetsAt, setSecondaryResetsAt] = useState(existing?.secondaryResetsAt ?? "");
  const [balanceUsd, setBalanceUsd] = useState(existing?.balanceUsd !== undefined ? String(existing.balanceUsd) : "");
  const [note, setNote] = useState(existing?.note ?? "");

  async function handleSubmit() {
    const parsePct = (val: string): number | undefined => {
      const trimmed = val.trim();
      if (!trimmed) return undefined;
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        throw new Error("Percentage values must be between 0 and 100.");
      }
      return num;
    };

    const parseUsd = (val: string): number | undefined => {
      const trimmed = val.trim().replace(/^\$/, "");
      if (!trimmed) return undefined;
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num < 0) {
        throw new Error("Balance must be a non-negative number.");
      }
      return num;
    };

    try {
      const override: ManualOverride = {
        providerId,
        accountKey,
        plan: plan.trim() || undefined,
        primaryLabel: primaryLabel.trim() || undefined,
        primaryUsedPercent: isOpenRouter ? undefined : parsePct(primaryUsed),
        primaryResetsAt: primaryResetsAt.trim() || undefined,
        secondaryLabel: secondaryLabel.trim() || undefined,
        secondaryUsedPercent: isOpenRouter ? undefined : parsePct(secondaryUsed),
        secondaryResetsAt: secondaryResetsAt.trim() || undefined,
        balanceUsd: isOpenRouter ? parseUsd(balanceUsd) : undefined,
        note: note.trim() || undefined,
        updatedAt: Date.now(),
      };

      if (!isOpenRouter && override.primaryUsedPercent === undefined && override.secondaryUsedPercent === undefined) {
        throw new Error("Enter at least one used percentage (0-100).");
      }
      if (isOpenRouter && override.balanceUsd === undefined) {
        throw new Error("Enter a balance amount in USD.");
      }

      await saveManualOverride(override);
      await showToast({ style: Toast.Style.Success, title: `Saved manual limit for ${meta.shortName}` });
      await onSaved();
      pop();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid input",
        message: err instanceof Error ? err.message : "Check the form values.",
      });
    }
  }

  async function handleClear() {
    await deleteManualOverride(accountKey);
    await showToast({ style: Toast.Style.Success, title: `Cleared manual override for ${meta.shortName}` });
    await onSaved();
    pop();
  }

  return (
    <Form
      navigationTitle={`Manual Limit — ${meta.name}${accountLabel ? ` (${accountLabel})` : ""}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Manual Limit" icon={Icon.Check} onSubmit={handleSubmit} />
          {existing ? (
            <Action
              title="Clear Manual Override"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={handleClear}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description text={`Set a manual limit for ${meta.name}. While set, it overrides automatic polling.`} />
      <Form.TextField id="plan" title="Plan" placeholder="Pro / Max / Ultra / Custom" value={plan} onChange={setPlan} />
      <Form.TextField
        id="primaryLabel"
        title="Primary Label"
        placeholder={isOpenRouter ? "Balance" : "5h / Monthly"}
        value={primaryLabel}
        onChange={setPrimaryLabel}
      />
      {isOpenRouter ? (
        <Form.TextField
          id="balanceUsd"
          title="Remaining Balance ($)"
          placeholder="12.50"
          value={balanceUsd}
          onChange={setBalanceUsd}
        />
      ) : (
        <>
          <Form.TextField
            id="primaryUsed"
            title="Primary Used %"
            placeholder="0 - 100"
            value={primaryUsed}
            onChange={setPrimaryUsed}
          />
          <Form.TextField
            id="primaryResetsAt"
            title="Primary Resets At"
            placeholder="Optional ISO date (e.g. 2026-12-27T00:00:00Z)"
            value={primaryResetsAt}
            onChange={setPrimaryResetsAt}
          />
          <Form.Separator />
          <Form.TextField
            id="secondaryLabel"
            title="Secondary Label"
            placeholder="7d / Weekly"
            value={secondaryLabel}
            onChange={setSecondaryLabel}
          />
          <Form.TextField
            id="secondaryUsed"
            title="Secondary Used %"
            placeholder="Optional (0 - 100)"
            value={secondaryUsed}
            onChange={setSecondaryUsed}
          />
          <Form.TextField
            id="secondaryResetsAt"
            title="Secondary Resets At"
            placeholder="Optional ISO date"
            value={secondaryResetsAt}
            onChange={setSecondaryResetsAt}
          />
        </>
      )}
      <Form.TextArea id="note" title="Note" placeholder="Optional note" value={note} onChange={setNote} />
    </Form>
  );
}
