import { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import type { CatalogOption, CatalogTool } from "./catalog.gen";
import {
  readOptions,
  resetOptions,
  writeOptions,
  type OptionValues,
} from "./lib";

const id = (o: CatalogOption) => `o:${o.key}`;

/** Why a number field is invalid, or undefined when it is fine. */
function numberProblem(o: CatalogOption, raw: string): string | undefined {
  if (o.kind !== "number" && o.kind !== "range") return undefined;
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(n)) return "Enter a number";
  if (o.min !== undefined && n < o.min) return `At least ${o.min}`;
  if (o.max !== undefined && n > o.max) return `At most ${o.max}`;
  return undefined;
}

/**
 * The tool's options as a Form. Saved per tool and used by every command that
 * runs it — list, chains, Transform Selection and the generators.
 */
export function OptionsForm(props: {
  tool: CatalogTool;
  onSaved?: () => void;
}) {
  const { tool, onSaved } = props;
  const { pop } = useNavigation();
  const [values, setValues] = useState<OptionValues | undefined>();
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  useEffect(() => {
    readOptions(tool).then(setValues);
  }, [tool]);

  function set(o: CatalogOption, value: string | number | boolean) {
    setValues((prev) => ({ ...prev, [o.key]: value }));
  }

  async function save(raw: Form.Values) {
    const next: OptionValues = {};
    const problems: Record<string, string | undefined> = {};
    for (const o of tool.options) {
      const v = raw[id(o)];
      if (o.kind === "number" || o.kind === "range") {
        const problem = numberProblem(o, String(v ?? ""));
        if (problem) problems[id(o)] = problem;
        next[o.key] = Number(v);
      } else if (o.kind === "checkbox") {
        next[o.key] = Boolean(v);
      } else {
        next[o.key] = String(v ?? "");
      }
    }
    setErrors(problems);
    if (Object.values(problems).some(Boolean)) return;
    await writeOptions(tool, next);
    await showToast({
      style: Toast.Style.Success,
      title: "Options saved",
      message: tool.name,
    });
    onSaved?.();
    pop();
  }

  async function reset() {
    await resetOptions(tool);
    setValues(await readOptions(tool));
    setErrors({});
    onSaved?.();
    await showToast({
      style: Toast.Style.Success,
      title: "Options reset",
      message: tool.name,
    });
  }

  return (
    <Form
      isLoading={values === undefined}
      navigationTitle={`${tool.name} · Options`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Options"
            icon={Icon.Check}
            onSubmit={save}
          />
          <Action
            title="Reset to Defaults"
            icon={Icon.ArrowCounterClockwise}
            onAction={reset}
          />
        </ActionPanel>
      }
    >
      {values
        ? tool.options.map((o) => {
            const value = values[o.key];
            switch (o.kind) {
              case "checkbox":
                return (
                  <Form.Checkbox
                    key={o.key}
                    id={id(o)}
                    label={o.label}
                    value={Boolean(value)}
                    onChange={(v) => set(o, v)}
                  />
                );
              case "select":
                return (
                  <Form.Dropdown
                    key={o.key}
                    id={id(o)}
                    title={o.label}
                    value={String(value)}
                    onChange={(v) => set(o, v)}
                  >
                    {o.choices.map((c) => (
                      <Form.Dropdown.Item
                        key={c.value}
                        value={c.value}
                        title={c.label}
                      />
                    ))}
                  </Form.Dropdown>
                );
              case "number":
              case "range":
                return (
                  <Form.TextField
                    key={o.key}
                    id={id(o)}
                    title={o.label}
                    info={
                      o.min !== undefined && o.max !== undefined
                        ? `${o.min} to ${o.max}`
                        : undefined
                    }
                    value={String(value)}
                    error={errors[id(o)]}
                    onChange={(v) => {
                      set(o, v);
                      setErrors((e) => ({ ...e, [id(o)]: undefined }));
                    }}
                  />
                );
              case "text":
                return o.secret ? (
                  <Form.PasswordField
                    key={o.key}
                    id={id(o)}
                    title={o.label}
                    info="Saved in Raycast's encrypted local storage."
                    value={String(value)}
                    onChange={(v) => set(o, v)}
                  />
                ) : (
                  <Form.TextField
                    key={o.key}
                    id={id(o)}
                    title={o.label}
                    value={String(value)}
                    onChange={(v) => set(o, v)}
                  />
                );
            }
          })
        : null}
    </Form>
  );
}
