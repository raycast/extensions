import { useScopedPush } from "@src/hooks/use-scoped-push";
import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  confirmAlert,
  Alert,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { useProfileContext } from "@src/hooks";
import type { Environment, StripeProfile } from "@src/types";
import { withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { hasAnyApiKey, isDefaultProfile, isEnvironment, maskApiKey, normalizeApiKey } from "@src/lib/profiles";
import { REMOVE_ALL_KEYS_UPDATE } from "@src/lib/profile-mutations";
import { environmentLabel } from "@src/lib/account-switch";
import {
  checkKeyAccount,
  resolveAccountId,
  suggestReadOnly,
  validateApiKeyInput,
  type AccountCheckResult,
} from "@src/lib/key-validation";
import { createStripeClient } from "@src/lib/stripe-client";

/**
 * Predefined color options for profile visual identification.
 */
const PROFILE_COLORS = [
  { name: "Stripe Purple", value: "#635BFF" },
  { name: "Blue", value: "#0070F3" },
  { name: "Green", value: "#50E3C2" },
  { name: "Orange", value: "#F5A623" },
  { name: "Red", value: "#F03E3E" },
  { name: "Pink", value: "#F81CE5" },
  { name: "Yellow", value: "#FFD60A" },
  { name: "Teal", value: "#14B8A6" },
];

/** Dropdown value for "no default environment: keep the one last used". */
const LAST_USED = "last-used";

type ProfileFormValues = {
  name: string;
  testApiKey: string;
  liveApiKey: string;
  readOnly: boolean;
  defaultEnvironment: string;
  accountId: string;
  color: string;
};

/** Editable profile fields as entered in the form (empty optional fields become `undefined`). */
type ProfileInput = Pick<
  StripeProfile,
  "name" | "testApiKey" | "liveApiKey" | "accountId" | "color" | "readOnly" | "defaultEnvironment"
>;

type KeyErrors = Partial<Record<Environment, string>>;

const KEY_FIELD: Record<Environment, "testApiKey" | "liveApiKey"> = { test: "testApiKey", live: "liveApiKey" };

/** Reads the account a key belongs to (`GET /v1/account`). The key never leaves this call. */
const checkKey = (key: string): Promise<AccountCheckResult> =>
  checkKeyAccount(() => createStripeClient(key).accounts.retrieveCurrent());

interface ProfileFormProps {
  /** The profile to edit; omit to create a new one. */
  profile?: StripeProfile;
  /** Saves the profile. Rejects if it could not be saved. */
  onSubmit: (input: ProfileInput) => Promise<void>;
}

/**
 * ProfileForm - Form for creating or editing a Stripe profile.
 *
 * On submit the keys are checked locally (type, environment, whitespace), then each new or changed key is checked
 * with Stripe by reading its account; the Live key's account fills in the account id (see `resolveAccountId`). A
 * rejected key is a field error; a check that could not run (offline) offers "Save Anyway" until the form is edited,
 * submitted again or closed. Keys never appear in errors or toasts.
 */
const ProfileForm = ({ profile, onSubmit }: ProfileFormProps) => {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();
  const [keyErrors, setKeyErrors] = useState<KeyErrors>({});
  const [isChecking, setIsChecking] = useState(false);
  const [accountId, setAccountId] = useState(profile?.accountId ?? "");
  const [readOnly, setReadOnly] = useState(profile?.readOnly === true);
  // Until the user ticks or unticks Read-only, it follows the keys: on for restricted keys. A saved choice counts as
  // touched, so editing a profile never flips it behind the user's back.
  const readOnlyTouched = useRef(profile?.readOnly !== undefined);
  const keysRef = useRef<Record<Environment, string>>({
    test: profile?.testApiKey ?? "",
    live: profile?.liveApiKey ?? "",
  });
  // Set while a key check or a save runs: a second submit (or "Save Anyway") is ignored meanwhile.
  const submitting = useRef(false);
  // The "Couldn't Check Key" toast whose "Save Anyway" would save the values that were checked. Any edit, a new
  // submit or closing the form drops it, so the action can never save stale values or pop another view.
  const pendingSave = useRef<Toast | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const toast = pendingSave.current;
      pendingSave.current = null;
      void toast?.hide();
    };
  }, []);

  /** Drops a pending "Save Anyway": the form changed since the check, so the user must submit again. */
  const dropPendingSave = () => {
    const toast = pendingSave.current;
    if (!toast) return;
    pendingSave.current = null;
    void toast.hide();
  };

  const handleKeyChange = (environment: Environment) => (value: string) => {
    dropPendingSave();
    keysRef.current = { ...keysRef.current, [environment]: value };
    if (keyErrors[environment]) setKeyErrors((errors) => ({ ...errors, [environment]: undefined }));
    if (!readOnlyTouched.current) setReadOnly(suggestReadOnly([keysRef.current.test, keysRef.current.live]));
  };

  /** Saves and closes the form. Returns without saving if the form was closed meanwhile. */
  const save = async (input: ProfileInput, detail?: string) => {
    if (!mounted.current) return;
    try {
      await onSubmit(input);
      await showToast({
        style: Toast.Style.Success,
        title: profile ? "Profile Updated" : "Profile Created",
        message: detail ? `${input.name}: ${detail}` : input.name,
      });
      if (mounted.current) pop();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to save profile" });
    }
  };

  const handleSubmit = async (values: ProfileFormValues) => {
    if (submitting.current) return;
    // A new submit supersedes an earlier "Save Anyway" offer.
    dropPendingSave();
    const name = values.name.trim();
    if (!name) setNameError("Name is required");

    const test = validateApiKeyInput(values.testApiKey, "test");
    const live = validateApiKeyInput(values.liveApiKey, "live");
    const localErrors: KeyErrors = {
      test: test.ok ? undefined : test.error,
      live: live.ok ? undefined : live.error,
    };
    setKeyErrors(localErrors);
    if (!name || !test.ok || !live.ok) return;

    const input: ProfileInput = {
      name,
      testApiKey: test.key,
      liveApiKey: live.key,
      accountId: values.accountId.trim() || undefined,
      color: values.color,
      readOnly: values.readOnly,
      defaultEnvironment: isEnvironment(values.defaultEnvironment) ? values.defaultEnvironment : undefined,
    };

    const changed = (environment: Environment) =>
      input[KEY_FIELD[environment]] !== normalizeApiKey(profile?.[KEY_FIELD[environment]]);
    const liveChanged = changed("live");

    // Only new or changed keys are checked with Stripe: renaming a profile needs no network.
    const toCheck = (["live", "test"] as const).filter(
      (environment) => !!input[KEY_FIELD[environment]] && changed(environment),
    );
    if (toCheck.length === 0) {
      // A removed Live key takes its account id with it.
      const { accountId: resolvedId } = resolveAccountId(input.accountId, {}, liveChanged);
      setAccountId(resolvedId ?? "");
      submitting.current = true;
      try {
        await save({ ...input, accountId: resolvedId });
      } finally {
        submitting.current = false;
      }
      return;
    }

    submitting.current = true;
    setIsChecking(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: toCheck.length > 1 ? "Checking keys…" : "Checking key…",
    });
    try {
      const results = await Promise.all(
        toCheck.map(async (environment) => ({
          environment,
          result: await checkKey(input[KEY_FIELD[environment]] as string),
        })),
      );
      if (!mounted.current) {
        // The form was closed while the keys were checked: nothing is saved.
        toast.style = Toast.Style.Failure;
        toast.title = "Profile Not Saved";
        toast.message = "The form was closed before the key check finished.";
        return;
      }

      const invalid = results.filter(({ result }) => result.status === "invalid");
      if (invalid.length > 0) {
        setKeyErrors(
          Object.fromEntries(
            invalid.map(({ environment, result }) => [environment, "message" in result ? result.message : undefined]),
          ),
        );
        toast.style = Toast.Style.Failure;
        toast.title = `${invalid.map(({ environment }) => environmentLabel(environment)).join(" and ")} Key Not Accepted`;
        toast.message = "Stripe rejected the key. Check it and try again.";
        return;
      }

      // The account id comes from the Live key only: a Test key may belong to a sandbox with its own id.
      const byEnvironment = Object.fromEntries(results.map(({ environment, result }) => [environment, result]));
      const { accountId: resolvedId, testAccountDiffers } = resolveAccountId(
        input.accountId,
        byEnvironment,
        liveChanged,
      );
      setAccountId(resolvedId ?? "");
      const checkedInput: ProfileInput = { ...input, accountId: resolvedId };
      const sandboxNote = testAccountDiffers ? "Test key belongs to a different account (sandbox)" : undefined;

      const unreachable = results.find(({ result }) => result.status === "unreachable")?.result;
      if (unreachable && unreachable.status === "unreachable") {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't Check Key";
        toast.message = unreachable.message;
        toast.primaryAction = {
          title: "Save Anyway",
          onAction: (t) => {
            void t.hide();
            // Only the offer still on screen counts: an edit, a new submit or closing the form withdrew it.
            if (pendingSave.current !== toast || !mounted.current || submitting.current) return;
            pendingSave.current = null;
            submitting.current = true;
            void save(checkedInput).finally(() => {
              submitting.current = false;
            });
          },
        };
        pendingSave.current = toast;
        return;
      }

      await toast.hide();
      const verified = [byEnvironment.live, byEnvironment.test].find((result) => result?.status === "ok");
      const accountDetail =
        verified?.status === "ok"
          ? verified.displayName
            ? `${verified.displayName} (${verified.accountId})`
            : verified.accountId
          : "key works; it can't read account details";
      await save(checkedInput, [accountDetail, sandboxNote].filter(Boolean).join(". "));
    } finally {
      submitting.current = false;
      setIsChecking(false);
    }
  };

  const isDefault = !!profile && isDefaultProfile(profile);

  return (
    <Form
      isLoading={isChecking}
      navigationTitle={profile ? `Edit ${profile.name}` : "New Stripe Account"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={profile ? "Update Profile" : "Create Profile"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          {isDefault && (
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
              shortcut={SHORTCUTS.OPEN_PREFERENCES}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Profile Name"
        placeholder="My Business Account"
        defaultValue={profile?.name}
        error={nameError}
        onChange={() => {
          dropPendingSave();
          if (nameError) setNameError(undefined);
        }}
      />

      <Form.Separator />

      {isDefault && (
        <Form.Description text="Keys set in the extension Preferences override these fields. Clear a key there to manage it here." />
      )}

      <Form.PasswordField
        id="testApiKey"
        title="Test API Key"
        placeholder="rk_test_… or sk_test_…"
        defaultValue={profile?.testApiKey}
        error={keyErrors.test}
        onChange={handleKeyChange("test")}
      />

      <Form.PasswordField
        id="liveApiKey"
        title="Live API Key"
        placeholder="rk_live_… or sk_live_…"
        defaultValue={profile?.liveApiKey}
        error={keyErrors.live}
        onChange={handleKeyChange("live")}
        info="A restricted key (rk_) with read access is safest. Keys are checked with Stripe when you save."
      />

      <Form.Checkbox
        id="readOnly"
        title="Permissions"
        label="Read-only (hide write actions)"
        value={readOnly}
        onChange={(value) => {
          dropPendingSave();
          readOnlyTouched.current = true;
          setReadOnly(value);
        }}
        info="Hides refunds, cancellations and create actions. On by default for restricted (rk_) keys, which can still have write access."
      />

      <Form.Dropdown
        id="defaultEnvironment"
        title="Default Environment"
        defaultValue={profile?.defaultEnvironment ?? LAST_USED}
        onChange={dropPendingSave}
        info="The environment to switch to when you make this account active, if it has a key for it."
      >
        <Form.Dropdown.Item value={LAST_USED} title="Use Last Used" icon={Icon.Clock} />
        <Form.Dropdown.Item value="live" title="Live" icon={Icon.Bolt} />
        <Form.Dropdown.Item value="test" title="Test" icon={Icon.Hammer} />
      </Form.Dropdown>

      <Form.Separator />

      <Form.TextField
        id="accountId"
        title="Account ID"
        placeholder="acct_…"
        value={accountId}
        onChange={(value) => {
          if (value !== accountId) dropPendingSave();
          setAccountId(value);
        }}
        info="Filled in from Stripe when a key is checked. For reference only."
      />

      <Form.Dropdown
        id="color"
        title="Color"
        defaultValue={profile?.color || PROFILE_COLORS[0].value}
        onChange={dropPendingSave}
      >
        {PROFILE_COLORS.map((color) => (
          <Form.Dropdown.Item key={color.value} value={color.value} title={color.name} />
        ))}
      </Form.Dropdown>

      <Form.Description text="Tip: Create keys in the Stripe Dashboard under Developers > API Keys." />
    </Form>
  );
};

/** Accessories for a profile row: key tags (masked key and default marker in the tooltip), read-only and active. */
const profileAccessories = (profile: StripeProfile, isActive: boolean): List.Item.Accessory[] => {
  const accessories: List.Item.Accessory[] = [];
  if (profile.readOnly) {
    accessories.push({
      tag: { value: "Read-only", color: Color.SecondaryText },
      icon: Icon.Lock,
      tooltip: "Actions that change Stripe data are hidden",
    });
  }
  for (const environment of ["test", "live"] as const) {
    const key = profile[KEY_FIELD[environment]];
    if (!key) continue;
    const isDefaultEnvironment = profile.defaultEnvironment === environment;
    accessories.push({
      tag: { value: environmentLabel(environment), color: environment === "test" ? Color.Blue : Color.Green },
      icon: isDefaultEnvironment ? Icon.Star : undefined,
      tooltip: `${maskApiKey(key)}${isDefaultEnvironment ? " (default environment)" : ""}`,
    });
  }
  if (!hasAnyApiKey(profile)) {
    accessories.push({ tag: { value: "No Keys", color: Color.Red } });
  }
  if (isActive) {
    accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Active" });
  }
  return accessories;
};

/**
 * Manage Profiles View - Create and manage multiple Stripe account profiles.
 *
 * - View, create, edit and delete profiles, and switch the active one
 * - Shows which keys (Test/Live) are configured, read-only accounts and the account id
 * - Remove All Keys from a profile without deleting it
 * - Prevents deletion of the last profile
 */
const ManageProfiles = () => {
  const { profiles, activeProfile, addProfile, updateProfile, deleteProfile, setActiveProfile } = useProfileContext();
  const { push } = useScopedPush();

  const handleCreateProfile = async (input: ProfileInput) => {
    await addProfile({ ...input, isDefault: false });
  };

  const handleUpdateProfile = (id: string) => async (input: ProfileInput) => {
    await updateProfile(id, input);
  };

  const handleDeleteProfile = async (profile: StripeProfile) => {
    if (profiles.length <= 1) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cannot Delete",
        message: "You must have at least one profile",
      });
      return;
    }

    const confirmed = await confirmAlert({
      title: "Delete Profile?",
      message: `"${profile.name}" and its keys are deleted. This cannot be undone.`,
      primaryAction: {
        title: "Delete",
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (!confirmed) {
      return;
    }

    try {
      await deleteProfile(profile.id);
      await showToast({
        style: Toast.Style.Success,
        title: "Profile Deleted",
        message: profile.name,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to delete profile" });
    }
  };

  const handleRemoveAllKeys = async (profile: StripeProfile) => {
    const isDefault = isDefaultProfile(profile);
    const confirmed = await confirmAlert({
      title: "Remove All Keys?",
      message: [
        `The Test and Live keys saved for "${profile.name}" are removed. The profile and its settings stay.`,
        isDefault
          ? "Keys set in the extension Preferences stay there and are used again. Clear them in Preferences too."
          : null,
        "This doesn't revoke the keys. If one leaked, roll it in the Stripe Dashboard.",
      ]
        .filter(Boolean)
        .join("\n\n"),
      icon: { source: Icon.Key, tintColor: Color.Red },
      primaryAction: { title: "Remove Keys", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    try {
      await updateProfile(profile.id, REMOVE_ALL_KEYS_UPDATE);
      await showToast({
        style: Toast.Style.Success,
        title: "Keys Removed",
        message: isDefault ? `${profile.name}: keys in Preferences stay there` : profile.name,
        primaryAction: isDefault
          ? { title: "Open Extension Preferences", onAction: () => void openExtensionPreferences() }
          : undefined,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to remove keys" });
    }
  };

  return (
    <List searchBarPlaceholder="Search accounts">
      <List.Section title="Profiles">
        {profiles.map((profile) => {
          const isActive = activeProfile?.id === profile.id;
          const isDefault = isDefaultProfile(profile);

          return (
            <List.Item
              key={profile.id}
              title={profile.name}
              subtitle={profile.accountId}
              keywords={profile.accountId ? [profile.accountId] : undefined}
              icon={{ source: Icon.Circle, tintColor: profile.color ?? Color.SecondaryText }}
              accessories={profileAccessories(profile, isActive)}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    {!isActive && (
                      <Action
                        title="Set as Active"
                        icon={Icon.CheckCircle}
                        onAction={() => setActiveProfile(profile.id)}
                      />
                    )}
                    <Action
                      title="Edit Profile"
                      icon={Icon.Pencil}
                      onAction={() =>
                        push(<ProfileForm profile={profile} onSubmit={handleUpdateProfile(profile.id)} />)
                      }
                      shortcut={SHORTCUTS.EDIT}
                    />
                    {profile.accountId && (
                      <Action.CopyToClipboard
                        title="Copy Account ID"
                        content={profile.accountId}
                        shortcut={SHORTCUTS.COPY_ID}
                      />
                    )}
                    {isDefault && (
                      <Action
                        title="Open Extension Preferences"
                        icon={Icon.Gear}
                        onAction={openExtensionPreferences}
                        shortcut={SHORTCUTS.OPEN_PREFERENCES}
                      />
                    )}
                  </ActionPanel.Section>
                  {/* Always present, so a destructive action is never the first or second (⌘↵) action. */}
                  <ActionPanel.Section>
                    <Action
                      title="Add New Profile"
                      icon={Icon.Plus}
                      onAction={() => push(<ProfileForm onSubmit={handleCreateProfile} />)}
                      shortcut={Keyboard.Shortcut.Common.New}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    {hasAnyApiKey(profile) && (
                      <Action
                        title="Remove All Keys"
                        icon={Icon.Key}
                        style={Action.Style.Destructive}
                        onAction={() => handleRemoveAllKeys(profile)}
                        shortcut={Keyboard.Shortcut.Common.RemoveAll}
                      />
                    )}
                    <Action
                      title="Delete Profile"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => handleDeleteProfile(profile)}
                      shortcut={SHORTCUTS.DELETE}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      <List.Section title="Actions">
        <List.Item
          title="Add New Profile"
          icon={{ source: Icon.Plus, tintColor: Color.Green }}
          actions={
            <ActionPanel>
              <Action
                title="Create Profile"
                icon={Icon.Plus}
                onAction={() => push(<ProfileForm onSubmit={handleCreateProfile} />)}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
};

export default withProfileContext(ManageProfiles, { skipGuide: true });
