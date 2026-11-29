import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  Keyboard,
  getPreferenceValues,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { calc, type CalcResponse, type Params } from "./api";
import { headline, toMarkdown } from "./format";

/** What a field measures decides how imperial input is converted. */
export type Measure = "weight" | "height" | "length" | "plain";

export type NumberField = {
  id: string;
  kind: "number";
  title: string;
  measure: Measure;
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
          <Action.CopyToClipboard
            title="Copy Full Breakdown"
            content={md}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        </ActionPanel>
      }
    />
  );
}

export function CalcForm({ calculator, title, fields }: Props) {
  const { units } = getPreferenceValues<{ units?: string }>();
  const imperial = units === "imperial";
  const { push } = useNavigation();
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);

  async function submit(values: Record<string, string | boolean>) {
    const params: Params = {};
    const errs: Record<string, string | undefined> = {};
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
        if (!s) {
          if (f.required) errs[f.id] = "Required";
          continue;
        }
        const n = Number(s);
        if (!Number.isFinite(n) || n <= 0) errs[f.id] = "Enter a number";
        else params[f.id] = toMetric(n, f.measure, imperial);
      }
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      const r = await calc(calculator, params);
      push(<Result r={r} title={title} imperial={imperial} />);
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not calculate",
        message: String((e as Error).message),
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading}
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate" icon={Icon.Calculator} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {fields.map((f) => {
        if (f.kind === "dropdown")
          return (
            <Form.Dropdown key={f.id} id={f.id} title={f.title} defaultValue={f.default} storeValue>
              {f.options.map((o) => (
                <Form.Dropdown.Item key={o.value} value={o.value} title={o.title} />
              ))}
            </Form.Dropdown>
          );
        if (f.kind === "checkbox") return <Form.Checkbox key={f.id} id={f.id} title={f.title} label={f.label} />;
        return (
          <Form.TextField
            key={f.id}
            id={f.id}
            title={f.title + unitLabel(f.measure, imperial) + (f.required ? "" : " — optional")}
            info={f.info}
            error={errors[f.id]}
            onChange={() => errors[f.id] && setErrors({ ...errors, [f.id]: undefined })}
            storeValue
          />
        );
      })}
      <Form.Description text="Results come from the free WIMSTA Calculation API (wimsta.com). Estimates, not medical advice." />
    </Form>
  );
}
