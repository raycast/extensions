import { Action, ActionPanel, Form, Icon, Toast, showHUD, showToast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import * as api from "../lib/api";
import { hostFromInput, normalizePattern } from "../lib/host";
import { reportFailure } from "../lib/toast";
import type { Target } from "../lib/types";

type Values = { pattern: string; enabled: boolean };

function patternError(value: string | undefined): string | undefined {
  // Accept what people actually paste: a full URL, not just a bare host.
  if (hostFromInput(value)) return undefined;
  const detail = normalizePattern(value ?? "");
  return detail.ok ? "Enter a host or paste a URL" : detail.error;
}

/**
 * The one place a target is created or edited, shared by the dashboard (pushed)
 * and the `add-target` command (root). The caller owns navigation, so the same
 * form can end in "back to the list" or "close the window".
 */
export function TargetForm({
  target,
  initialPattern,
  prefill,
  navigationTitle,
  onSaved,
}: {
  target?: Target;
  initialPattern?: string;
  /** Filled in after mount, once the active tab has been read. Never overwrites typing. */
  prefill?: string;
  /** Only for pushed views; the `add-target` command relies on Raycast's command title. */
  navigationTitle?: string;
  onSaved?: (kind: "added" | "updated", pattern: string) => void | Promise<void>;
}) {
  const initial = target?.pattern ?? initialPattern ?? "";
  const [busy, setBusy] = useState(false);

  const editing = target !== undefined;
  const prefilled = useRef(false);
  // `handleSubmit` only carries the values, so the pressed action is noted here.
  const addAnother = useRef(false);

  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<Values>({
    initialValues: { pattern: initial, enabled: target?.enabled ?? true },
    validation: { pattern: patternError },
    onSubmit: (submitted) => submit(submitted, addAnother.current),
  });
  const { pattern } = values;

  // Raycast's TextField fires onChange once on mount, so "did the user type?" is
  // measured against the initial value, not against a change counter.
  useEffect(() => {
    if (!prefill || editing || prefilled.current) return;
    if (pattern !== initial) return;
    prefilled.current = true;
    setValue("pattern", prefill);
    setValidationError("pattern", undefined);
  }, [prefill, editing, pattern, initial, setValue, setValidationError]);

  async function submit(values: Values, keepOpen: boolean) {
    if (busy) return;

    const parsed = hostFromInput(values.pattern);
    if (!parsed) return;

    setBusy(true);
    let storedNote: string | undefined;
    try {
      if (target) {
        await api.updateTarget(target.id, { pattern: parsed, enabled: values.enabled });
      } else {
        const result = await api.addTarget(parsed, values.enabled);
        if (result.pattern !== parsed) {
          // The app canonicalises further; show what it actually stored.
          storedNote = `Stored as ${result.pattern}`;
        }
      }

      const title = target ? `Saved ${parsed}` : `${values.enabled ? "Routing" : "Saved"} ${parsed}`;
      if (keepOpen) {
        // A HUD closes Raycast; a toast keeps the form open for the next target.
        await showToast({ style: Toast.Style.Success, title, message: storedNote });
        setValue("pattern", "");
      } else {
        await showHUD(storedNote ? `${title} · ${storedNote}` : title);
        await onSaved?.(target ? "updated" : "added", parsed);
      }
    } catch (submitError) {
      await reportFailure(submitError, editing ? "Couldn't update the target" : "Couldn't add the target");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.SubmitForm<Values>
              title={editing ? "Save Target" : "Add Target"}
              icon={Icon.CheckCircle}
              onSubmit={(submitted) => {
                addAnother.current = false;
                return handleSubmit(submitted);
              }}
            />
            {!editing ? (
              <Action.SubmitForm<Values>
                title="Add and Add Another"
                icon={Icon.Plus}
                onSubmit={(submitted) => {
                  addAnother.current = true;
                  return handleSubmit(submitted);
                }}
              />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.TextField title="Host" placeholder="api.example.com or *.example.com" {...itemProps.pattern} />
      <Form.Checkbox title="Routing" label="Route this host through the tunnel" {...itemProps.enabled} />
      <Form.Description text="Only the host is stored — scheme, port and path are dropped. Use *.example.com to cover every subdomain." />
    </Form>
  );
}
