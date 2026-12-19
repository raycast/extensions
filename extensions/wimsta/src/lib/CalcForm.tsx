import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  Keyboard,
  LocalStorage,
  getPreferenceValues,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { calc, type CalcResponse, type Params } from "./api";
import { headline, toMarkdown } from "./format";

/** What a field measures decides how imperial input is converted. */
export type Measure = "weight" | "height" | "length" | "plain";

export type NumberField = {
  id: string;
  kind: "number";
  title: string;
  measure: Measure;
  /** Typical metric value, shown as the placeholder (converted for imperial). */
  example: number;
  /** Range the API accepts, in metric units (kg, cm). */
  min?: number;
  max?: number;
  required?: boolean;
  info?: string;
};

export type Field =
  | NumberField
  | { id: string; kind: "dropdown"; title: string; options: { title: string; value: string }[]; default?: string }
  | { id: string; kind: "checkbox"; title: string; label: string };

interface Props {
  calculator: string;
  title: string;
  fields: Field[];
}

const LB_TO_KG = 0.45359237;
const IN_TO_CM = 2.54;

function unitLabel(m: Measure, imperial: boolean): string {
  if (m === "weight") return imperial ? " (lb)" : " (kg)";
  if (m === "height" || m === "length") return imperial ? " (in)" : " (cm)";
  return "";
}

function toMetric(v: number, m: Measure, imperial: boolean): number {
  if (!imperial) return v;
  if (m === "weight") return Math.round(v * LB_TO_KG * 10) / 10;
  if (m === "height" || m === "length") return Math.round(v * IN_TO_CM * 10) / 10;
  return v;
}

function Result({ r, title, imperial }: { r: CalcResponse; title: string; imperial: boolean }) {
  const md = toMarkdown(r, title, imperial);
  return (
    <Detail
      markdown={md}
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Result" content={`${title}: ${headline(r, imperial)} (WIMSTA)`} />
          <Action.OpenInBrowser title="Open on WIMSTA Website" url={r.page_url} />
          <Action.CopyToClipboard title="Copy Full Breakdown" content={md} shortcut={Keyboard.Shortcut.Common.Copy} />
        </ActionPanel>
      }
    />
  );
}

type FormValues = Record<string, string | boolean>;

function fromMetric(v: number, m: Measure, imperial: boolean): number {
  if (!imperial) return v;
  if (m === "weight") return Math.round(v / LB_TO_KG);
  if (m === "height" || m === "length") return Math.round(v / IN_TO_CM);
  return v;
}

/** Saved values live under a key per unit system, so a switch never reinterprets lb as kg. */
export function CalcForm(props: Props) {
  const { units } = getPreferenceValues<Preferences>();
  const storageKey = `form:${props.calculator}:${units === "imperial" ? "imperial" : "metric"}`;
  const { data: saved, isLoading } = usePromise(
    async (key: string) => {
      const raw = await LocalStorage.getItem<string>(key);
      try {
        const v: unknown = raw ? JSON.parse(raw) : null;
        return v && typeof v === "object" ? (v as FormValues) : {};
      } catch {
        // Unreadable saved inputs: start with an empty form rather than failing.
        return {};
      }
    },
    [storageKey],
  );
  if (isLoading || !saved) return <Form isLoading />;
  return <CalcFormInner key={storageKey} {...props} storageKey={storageKey} saved={saved} />;
}

function CalcFormInner({
  calculator,
  title,
  fields,
  storageKey,
  saved,
}: Props & { storageKey: string; saved: FormValues }) {
  const { units } = getPreferenceValues<Preferences>();
  const imperial = units === "imperial";
  const { push } = useNavigation();
  const [submitting, setSubmitting] = useState(false);

  const initialValues: FormValues = {};
  const validation: Record<string, (value: string | boolean | undefined) => string | undefined> = {};
  for (const f of fields) {
    const v = saved[f.id];
    if (f.kind === "checkbox") initialValues[f.id] = v === true;
    else if (f.kind === "dropdown") initialValues[f.id] = typeof v === "string" ? v : (f.default ?? "");
    else {
      initialValues[f.id] = typeof v === "string" ? v : "";
      validation[f.id] = (value) => {
        const s = String(value ?? "")
          .trim()
          .replace(",", ".");
        if (!s) return f.required ? "Required" : undefined;
        if (!/^\d+(\.\d+)?$/.test(s)) return "Enter a number, e.g. " + fromMetric(f.example, f.measure, imperial);
        const metric = toMetric(Number(s), f.measure, imperial);
        if (f.min !== undefined && f.max !== undefined && (metric < f.min || metric > f.max)) {
          let lo = fromMetric(f.min, f.measure, imperial);
          let hi = fromMetric(f.max, f.measure, imperial);
          while (toMetric(lo, f.measure, imperial) < f.min) lo++;
          while (toMetric(hi, f.measure, imperial) > f.max) hi--;
          return `Between ${lo} and ${hi}${unitLabel(f.measure, imperial).replace(/[()]/g, "")}`;
        }
        return undefined;
      };
    }
  }

  const { handleSubmit, itemProps } = useForm<FormValues>({
    initialValues,
    validation,
    async onSubmit(values) {
      const params: Params = {};
      for (const f of fields) {
        const raw = values[f.id];
        if (f.kind === "checkbox") {
          if (raw === true) params[f.id] = true;
        } else if (f.kind === "dropdown") {
          if (raw) params[f.id] = String(raw);
        } else {
          const s = String(raw ?? "")
            .trim()
            .replace(",", ".");
          if (s) params[f.id] = toMetric(Number(s), f.measure, imperial);
        }
      }
      if (submitting) return;
      setSubmitting(true);
      try {
        const r = await calc(calculator, params);
        // Remember inputs only after a successful calculation; a storage error must not hide the result.
        await LocalStorage.setItem(storageKey, JSON.stringify(values)).catch(() => undefined);
        push(<Result r={r} title={title} imperial={imperial} />);
      } catch (e) {
        await showFailureToast(e, { title: "Could not calculate" });
      } finally {
        setSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={submitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate" icon={Icon.Calculator} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {fields.map((f) => {
        if (f.kind === "dropdown")
          return (
            <Form.Dropdown key={f.id} title={f.title} {...(itemProps[f.id] as Form.ItemProps<string>)}>
              {f.options.map((o) => (
                <Form.Dropdown.Item key={o.value} value={o.value} title={o.title} />
              ))}
            </Form.Dropdown>
          );
        if (f.kind === "checkbox")
          return (
            <Form.Checkbox
              key={f.id}
              title={f.title}
              label={f.label}
              {...(itemProps[f.id] as Form.ItemProps<boolean>)}
            />
          );
        return (
          <Form.TextField
            key={f.id}
            title={f.title + unitLabel(f.measure, imperial) + (f.required ? "" : " — optional")}
            placeholder={`e.g. ${fromMetric(f.example, f.measure, imperial)}`}
            info={f.info}
            {...(itemProps[f.id] as Form.ItemProps<string>)}
          />
        );
      })}
      <Form.Description text="Results come from the free WIMSTA Calculation API (wimsta.com). Estimates, not medical advice." />
    </Form>
  );
}
