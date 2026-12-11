import { Action, ActionPanel, Detail, Form, LocalStorage, popToRoot, showToast, Toast } from "@raycast/api";
import { useState } from "react";

import { parseWidgetAccountSelections, WIDGET_ACCOUNTS_KEY } from "./widget-config.ts";
import type { WidgetAccountField } from "./widget-config.ts";
import { WIDGET_AGENT_NAMES } from "./widget-metrics.ts";

const AUTOMATIC_ACCOUNT = "first-available-account";

export function WidgetAccountsForm({ fields }: { fields: WidgetAccountField[] }) {
  const [isSaving, setIsSaving] = useState(false);

  if (fields.length === 0) {
    return (
      <Detail
        navigationTitle="Choose Widget Accounts"
        markdown={
          "## No accounts to choose from\n\n" +
          "Use **Choose Widget Agents** in the widget's ⌘K menu to select a provider with accounts. " +
          "Pick the same provider in multiple slots to show multiple accounts."
        }
      />
    );
  }

  async function save(values: Record<string, string>): Promise<void> {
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
      await showToast({ style: Toast.Style.Failure, title: "Couldn't save widget accounts", message: String(error) });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Form
      navigationTitle="Choose Widget Accounts"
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
          {options.map(({ id, label }, position) => (
            <Form.Dropdown.Item
              key={id}
              value={id}
              title={
                options.some((option) => option.label === label && option.id !== id)
                  ? `${label} (${position + 1})`
                  : label
              }
            />
          ))}
        </Form.Dropdown>
      ))}
    </Form>
  );
}
