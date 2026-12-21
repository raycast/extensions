import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import type { CatalogOption, CatalogTool } from "./catalog.gen";
import {
  readOptions,
  resetOptions,
  writeOptions,
  type OptionValues,
} from "./lib";

const id = (o: CatalogOption) => `o:${o.key}`;

type FormState = Record<string, string | boolean>;

/** Why a number field is invalid, or undefined when it is fine. */
function numberProblem(o: CatalogOption, raw: string): string | undefined {
  if (o.kind !== "number" && o.kind !== "range") return undefined;
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(n)) return "Enter a number";
  if (o.min !== undefined && n < o.min) return `At least ${o.min}`;
  if (o.max !== undefined && n > o.max) return `At most ${o.max}`;
  return undefined;
}

/** Example text for a field, never the saved value of a secret. */
function placeholderFor(o: CatalogOption): string {
  if (o.kind === "number" || o.kind === "range") {
    return o.min !== undefined && o.max !== undefined
      ? `${o.min} to ${o.max}`
      : "A number";
  }
  if (o.kind === "text") return o.secret ? "Key or passphrase" : "Text";
  return "";
}

function toFormState(tool: CatalogTool, values: OptionValues): FormState {
  const state: FormState = {};
  for (const o of tool.options) {
    const v = values[o.key];
    state[id(o)] = o.kind === "checkbox" ? Boolean(v) : String(v ?? "");
  }
  return state;
}

/**
 * The tool's options as a Form. Saved per tool and used by every command that
 * runs it — list, chains, Transform Selection and the generators.
 */
export function OptionsForm(props: {
  tool: CatalogTool;
  onSaved?: () => void;
}) {
  const { tool } = props;
  const { data: values, revalidate } = usePromise(readOptions, [tool]);
  if (values === undefined) return <Form isLoading />;
  return (
    <OptionsFormBody
      key={JSON.stringify(values)}
      {...props}
      values={values}
      reload={revalidate}
    />
  );
}

function OptionsFormBody(props: {
  tool: CatalogTool;
  values: OptionValues;
  onSaved?: () => void;
  reload: () => void;
}) {
  const { tool, values, onSaved, reload } = props;
  const { pop } = useNavigation();

  const validation: NonNullable<
    Parameters<typeof useForm<FormState>>[0]["validation"]
  > = {};
  for (const o of tool.options) {
    if (o.kind === "number" || o.kind === "range") {
      validation[id(o)] = (v) => numberProblem(o, String(v ?? ""));
    }
  }

  const { handleSubmit, itemProps } = useForm<FormState>({
    initialValues: toFormState(tool, values),
    validation,
    onSubmit: async (raw) => {
      const next: OptionValues = {};
      for (const o of tool.options) {
        const v = raw[id(o)];
        if (o.kind === "number" || o.kind === "range") next[o.key] = Number(v);
        else if (o.kind === "checkbox") next[o.key] = Boolean(v);
        else next[o.key] = String(v ?? "");
      }
      await writeOptions(tool, next);
      await showToast({
        style: Toast.Style.Success,
        title: "Options Saved",
        message: tool.name,
      });
      onSaved?.();
      pop();
    },
  });

  async function reset() {
    await resetOptions(tool);
    reload();
    onSaved?.();
    await showToast({
      style: Toast.Style.Success,
      title: "Options Reset",
      message: tool.name,
    });
  }

  return (
    <Form
      navigationTitle={`${tool.name} · Options`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Options"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          <Action
            title="Reset to Defaults"
            icon={Icon.ArrowCounterClockwise}
            onAction={reset}
          />
        </ActionPanel>
      }
    >
      {tool.options.map((o) => {
        switch (o.kind) {
          case "checkbox":
            return (
              <Form.Checkbox
                key={o.key}
                label={o.label}
                {...(itemProps[id(o)] as Form.ItemProps<boolean>)}
              />
            );
          case "select":
            return (
              <Form.Dropdown
                key={o.key}
                title={o.label}
                {...(itemProps[id(o)] as Form.ItemProps<string>)}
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
                title={o.label}
                placeholder={placeholderFor(o)}
                {...(itemProps[id(o)] as Form.ItemProps<string>)}
              />
            );
          case "text":
            return o.secret ? (
              <Form.PasswordField
                key={o.key}
                title={o.label}
                placeholder={placeholderFor(o)}
                info="Saved in Raycast's encrypted local storage."
                {...(itemProps[id(o)] as Form.ItemProps<string>)}
              />
            ) : (
              <Form.TextField
                key={o.key}
                title={o.label}
                placeholder={placeholderFor(o)}
                {...(itemProps[id(o)] as Form.ItemProps<string>)}
              />
            );
        }
      })}
    </Form>
  );
}
