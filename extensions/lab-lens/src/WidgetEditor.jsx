import React, { useState } from "react";
import {
  Action,
  ActionPanel,
  Form,
  LocalStorage,
  popToRoot,
} from "@raycast/api";
import { widgetKey, widgetRows } from "./widgetData.mjs";

export default function WidgetEditor({ initial }) {
  const [error, setError] = useState("");
  async function save({ tests }) {
    const value = tests.trim();
    const invalid = widgetRows("custom", value).find((row) => !row.test);
    if (invalid) {
      setError(
        value
          ? invalid.title +
              " · Use a test name or panel without a measured value."
          : "Enter at least one test.",
      );
      return;
    }
    try {
      await LocalStorage.setItem(widgetKey, value);
      await popToRoot();
    } catch {
      setError("Could not save the list. Try again.");
    }
  }
  return (
    <Form
      navigationTitle="Custom Widget Tests"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Tests" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="tests"
        title="Custom tests"
        placeholder="Hb, potassium, CRP, TSH"
        defaultValue={initial}
        error={error || undefined}
        onChange={() => setError("")}
      />
      <Form.Description text="Separate names, abbreviations or panels with commas in display order. Do not enter patient details or measured values." />
    </Form>
  );
}
