import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { MemoryCache } from "../lib/cache";
import { OdooClient } from "../lib/client";
import { invalidateConnectionVerification } from "../lib/connection-cache";
import { toUserMessage } from "../lib/errors";
import { profileToInput, saveProfile, validateProfileInput } from "../lib/profiles";
import { clearProfileCache } from "../lib/raycast-cache";
import { getResolvedPreferences } from "../lib/raycast-preferences";
import { raycastStore } from "../lib/raycast-storage";
import { Profile, ProfileInput } from "../lib/types";

interface Props {
  profile?: Profile;
  onSaved?: (profile: Profile) => void;
  closeOnSave?: boolean;
  navigationTitle?: string;
}

const EMPTY: ProfileInput = { name: "", url: "", database: "", login: "", apiKey: "" };

export default function ProfileForm({ profile, onSaved, closeOnSave = true, navigationTitle }: Props) {
  const { pop } = useNavigation();
  const [values, setValues] = useState<ProfileInput>(profile ? profileToInput(profile) : EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileInput, string>>>({});

  const update = (field: keyof ProfileInput) => (value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const handleSubmit = async () => {
    const prefs = getResolvedPreferences();
    const validation = validateProfileInput(values, { allowInsecureLoopback: prefs.allowInsecureLoopback });
    setErrors(validation.errors);
    if (!validation.valid) {
      showFailureToast({
        title: "Invalid profile",
        message: Object.values(validation.errors)[0] ?? "Check the form fields",
      });
      return;
    }
    try {
      const saved = await saveProfile(raycastStore, values, profile?.id, {
        allowInsecureLoopback: prefs.allowInsecureLoopback,
      });
      if (profile) {
        invalidateConnectionVerification(profile.id);
      }
      if (
        profile &&
        (profile.url !== saved.url ||
          profile.database !== saved.database ||
          profile.login !== saved.login ||
          profile.apiKey !== saved.apiKey)
      ) {
        clearProfileCache(profile.id);
      }
      showToast({
        style: Toast.Style.Success,
        title: profile ? "Profile updated" : "Profile added",
        message: saved.name,
      });
      onSaved?.(saved);
      if (closeOnSave) {
        pop();
      }
    } catch (error) {
      showFailureToast({
        title: "Could not save profile",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleTest = async () => {
    const prefs = getResolvedPreferences();
    const validation = validateProfileInput(values, { allowInsecureLoopback: prefs.allowInsecureLoopback });
    setErrors(validation.errors);
    if (!validation.valid || !validation.normalizedUrl) {
      showFailureToast({
        title: "Invalid profile",
        message: Object.values(validation.errors)[0] ?? "Check the form fields",
      });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Testing connection" });
    try {
      const temporary: Profile = {
        id: profile?.id ?? "unsaved-profile",
        name: values.name.trim() || "Test",
        url: validation.normalizedUrl,
        database: values.database.trim(),
        login: values.login.trim(),
        apiKey: values.apiKey.trim(),
        createdAt: "",
      };
      const client = new OdooClient({
        profile: temporary,
        apiMode: prefs.apiMode,
        cache: new MemoryCache(),
        allowInsecureLoopback: prefs.allowInsecureLoopback,
      });
      const info = await client.testConnection();
      toast.style = Toast.Style.Success;
      toast.title = "Connection successful";
      toast.message = info.mode === "json2" ? "Using Odoo JSON-2 API" : "Using legacy JSON-RPC API";
    } catch (error) {
      const message = toUserMessage(error);
      toast.style = Toast.Style.Failure;
      toast.title = message.title;
      toast.message = message.message;
    }
  };

  return (
    <Form
      navigationTitle={navigationTitle ?? (profile ? `Edit ${profile.name}` : undefined)}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={profile ? "Save Profile" : "Add Profile"}
            icon={Icon.CheckCircle}
            onSubmit={handleSubmit}
          />
          <Action
            title="Test Connection"
            icon={Icon.Globe}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "t" },
              Windows: { modifiers: ["ctrl"], key: "t" },
            }}
            onAction={handleTest}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Connection"
        text="Connect to an Odoo instance with your login and an API key. Create API keys in Odoo under Preferences → Account Security → API Keys. Profiles are stored locally on this device."
      />
      <Form.TextField
        id="name"
        title="Profile Name"
        placeholder="Production"
        value={values.name}
        error={errors.name}
        onChange={update("name")}
      />
      <Form.TextField
        id="url"
        title="Odoo URL"
        placeholder="https://mycompany.odoo.com"
        info="HTTPS is required for remote Odoo instances. Plain HTTP is only allowed for localhost when 'Allow HTTP for localhost (development only)' is enabled in Raycast extension preferences."
        value={values.url}
        error={errors.url}
        onChange={update("url")}
      />
      <Form.TextField
        id="database"
        title="Database"
        placeholder="mycompany"
        value={values.database}
        error={errors.database}
        onChange={update("database")}
      />
      <Form.TextField
        id="login"
        title="User Login"
        placeholder="admin@example.com"
        value={values.login}
        error={errors.login}
        onChange={update("login")}
      />
      <Form.PasswordField
        id="apiKey"
        title="API Key"
        placeholder="Odoo API key"
        info="Use a dedicated Odoo user with least-privilege access where possible. The key is stored locally in Raycast and never written to the cache."
        value={values.apiKey}
        error={errors.apiKey}
        onChange={update("apiKey")}
      />
    </Form>
  );
}
