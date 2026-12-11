import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";

import { dashboardDisplayName } from "../lib/deeplinks";
import { type ConnectionPreferences, type Dashboard, type DashboardPatch, patchDashboard } from "../lib/metrix";
import { showMetrixErrorToast } from "./settings-actions";

interface DashboardFormProps {
  dashboard: Dashboard;
  preferences: ConnectionPreferences;
  onSaved: () => void;
}

interface TextPatchFormConfig extends DashboardFormProps {
  fieldId: string;
  fieldTitle: string;
  placeholder: string;
  initialValue: string;
  navigationTitle: string;
  submitTitle: string;
  description?: { title: string; text: string };
  errorTitle: string;
  buildPatch: (trimmed: string) => DashboardPatch;
  successToast: (trimmed: string) => { title: string; message: string };
}

function DashboardTextPatchForm({
  dashboard,
  preferences,
  onSaved,
  fieldId,
  fieldTitle,
  placeholder,
  initialValue,
  navigationTitle,
  submitTitle,
  description,
  errorTitle,
  buildPatch,
  successToast,
}: TextPatchFormConfig) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(initialValue);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  async function handleSubmit() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const trimmed = value.trim();
      await patchDashboard(preferences, dashboard.id, buildPatch(trimmed));
      const feedback = successToast(trimmed);
      await showToast({ style: Toast.Style.Success, ...feedback });
      onSaved();
      pop();
    } catch (error) {
      await showMetrixErrorToast(errorTitle, error);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id={fieldId} title={fieldTitle} placeholder={placeholder} value={value} onChange={setValue} />
      {description && <Form.Description title={description.title} text={description.text} />}
    </Form>
  );
}

export function RenameDashboardForm(props: DashboardFormProps) {
  const { dashboard } = props;
  return (
    <DashboardTextPatchForm
      {...props}
      fieldId="name"
      fieldTitle="Display Name"
      placeholder="Leave blank to restore author title"
      initialValue={dashboard.name}
      navigationTitle={`Rename ${dashboardDisplayName(dashboard)}`}
      submitTitle="Save Name"
      description={{
        title: "Instance",
        text: `${dashboard.dashboard_id} (${dashboard.id}) — Renaming updates only your local label.`,
      }}
      errorTitle="Could Not Rename Dashboard"
      buildPatch={(name) => ({ name })}
      successToast={(trimmed) => ({
        title: trimmed ? "Dashboard Renamed" : "Restored Author Title",
        message: trimmed || dashboard.title || dashboard.id,
      })}
    />
  );
}

export function CreateGroupForm(props: DashboardFormProps) {
  const { dashboard } = props;
  return (
    <DashboardTextPatchForm
      {...props}
      fieldId="group"
      fieldTitle="Sidebar Group"
      placeholder="Enter a group name (or leave blank to clear)"
      initialValue={dashboard.group ?? ""}
      navigationTitle={`Move ${dashboardDisplayName(dashboard)}`}
      submitTitle="Save Group"
      errorTitle="Could Not Update Group"
      buildPatch={(group) => ({ group })}
      successToast={(trimmed) => ({
        title: trimmed ? `Moved to ${trimmed}` : "Cleared Custom Group",
        message: dashboardDisplayName(dashboard),
      })}
    />
  );
}
