import React, { useState } from "react";
import { ActionPanel, Action, Form, Detail, useNavigation } from "@raycast/api";
import { Note, calculatorDisclaimer } from "./Native";
import { calculate } from "./calcs.mjs";
export function Result({ calc: c, values }) {
  const result = calculate(c, values);
  const lines = c.inputs
    .map((x, i) => "- " + x.title + " **" + values[i] + "**")
    .join("\n");
  const md = [
    "# " + result,
    "## " + c.title,
    c.note,
    "### Inputs",
    lines,
    "### Method",
    c.formula,
    "Method source · " + new URL(c.url).hostname.replace(/^www\./i, ""),
    "---",
    "*" + calculatorDisclaimer + "*",
  ].join("\n\n");
  return (
    <Detail
      navigationTitle={c.title}
      markdown={md}
      actions={
        <ActionPanel>
          <Action.Push
            title="View Method"
            target={
              <Note
                disclaimer={calculatorDisclaimer}
                title={c.title}
                body={c.formula + "\n\n" + c.note}
                source={new URL(c.url).hostname}
              />
            }
          />
          <Action.CopyToClipboard
            title="Copy Calculation"
            content={c.title + " · " + result}
          />
        </ActionPanel>
      }
    />
  );
}
export function Calculator({ calc: c }) {
  const { push } = useNavigation();
  const [error, setError] = useState("");
  function submit(data) {
    const values = c.inputs.map((x) => data[x.key]);
    try {
      calculate(c, values);
      setError("");
      push(<Result calc={c} values={values} />);
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Form
      enableDrafts={false}
      navigationTitle={c.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate" onSubmit={submit} />
          <Action.Push
            title="View Method"
            target={
              <Note
                disclaimer={calculatorDisclaimer}
                title={c.title}
                body={c.formula + "\n\n" + c.note}
                source={new URL(c.url).hostname}
              />
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description title={c.id} text={c.note} />
      {error && <Form.Description title="Check input" text={error} />}
      {c.inputs.map(({ key, title, min }) =>
        Array.isArray(min) ? (
          <Form.Dropdown
            key={key}
            id={key}
            title={title}
            storeValue={false}
            defaultValue="unset"
          >
            <Form.Dropdown.Item value="unset" title="Choose…" />
            {min.map((v) => (
              <Form.Dropdown.Item
                key={v}
                value={v}
                title={{ m: "Male", f: "Female", yes: "Yes", no: "No" }[v]}
              />
            ))}
          </Form.Dropdown>
        ) : (
          <Form.TextField
            placeholder={String(min) + " or more"}
            key={key}
            id={key}
            title={title}
            storeValue={false}
          />
        ),
      )}
      <Form.Description title="Method" text={c.formula} />
      <Form.Description text={calculatorDisclaimer} />
    </Form>
  );
}
