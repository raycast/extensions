import { Action, ActionPanel, Detail, Form, LocalStorage, popToRoot } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";

import {
  AUTOMATIC_ACCOUNT,
  duplicateWidgetPin,
  parseWidgetAccountSelections,
  WIDGET_ACCOUNTS_KEY,
} from "./widget-config.ts";
import type { WidgetAccountField } from "./widget-config.ts";
import { WIDGET_AGENT_NAMES } from "./widget-metrics.ts";

export function WidgetAccountsForm({ fields }: { fields: WidgetAccountField[] }) {
  const [isSaving, setIsSaving] = useState(false);

  if (fields.length === 0) {
    return (
      <Detail
        markdown={
          "## No accounts to choose from\n\n" +
          "Use **Choose Widget Agents** in the widget's ⌘K menu to select a provider with accounts. " +
          "Pick the same provider in multiple slots to show multiple accounts."
        }
      />
    );
  }

  async function save(values: Record<string, string>): Promise<void> {
    const duplicate = duplicateWidgetPin(fields, values);
    if (duplicate) {
      await showFailureToast(new Error(duplicate), { title: "Duplicate widget account and quota" });
      return;
    }
    setIsSaving(true);
    try {
      const current = await LocalStorage.getItem<string>(WIDGET_ACCOUNTS_KEY);
      const selections = parseWidgetAccountSelections(current);
      for (const { index, agentId } of fields) {
        const accountId = values[`account-${index}`];
        selections[index] = accountId && accountId !== AUTOMATIC_ACCOUNT ? { agentId, accountId } : undefined;
      }
      await LocalStorage.setItem(WIDGET_ACCOUNTS_KEY, JSON.stringify(selections));
      await popToRoot({ clearSearchBar: true });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't save widget accounts" });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Form
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Widget Accounts" onSubmit={save} />
        </ActionPanel>
      }
    >
      {fields.map(({ index, agentId, accountId, options }) => (
        <Form.Dropdown
          key={index}
          id={`account-${index}`}
          title={`Agent ${index + 1} (${WIDGET_AGENT_NAMES[agentId]})`}
          defaultValue={accountId ?? AUTOMATIC_ACCOUNT}
        >
          <Form.Dropdown.Item value={AUTOMATIC_ACCOUNT} title="Automatic" />
          {accountId && !options.some(({ id }) => id === accountId) && (
            <Form.Dropdown.Item value={accountId} title="Previously selected account (unavailable)" />
          )}
          {options.map(({ id, label }) => (
            <Form.Dropdown.Item key={id} value={id} title={label} />
          ))}
        </Form.Dropdown>
      ))}
    </Form>
  );
}
