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
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { useProfileContext } from "@src/hooks";
import type { StripeProfile } from "@src/types";
import { withProfileContext } from "@src/components";
import { SHORTCUTS } from "@src/constants/keyboard-shortcuts";
import { isDefaultProfile, maskApiKey, normalizeApiKey } from "@src/lib/profiles";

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

/**
 * Props for the ProfileForm component.
 */
type ProfileFormValues = {
  name: string;
  testApiKey: string;
  liveApiKey: string;
  accountId: string;
  color: string;
};

/** Editable profile fields as entered in the form (empty optional fields become `undefined`). */
type ProfileInput = Pick<StripeProfile, "name" | "testApiKey" | "liveApiKey" | "accountId" | "color">;

interface ProfileFormProps {
  /** The profile to edit; omit to create a new one. */
  profile?: StripeProfile;
  /** Saves the profile. Rejects if it could not be saved. */
  onSubmit: (input: ProfileInput) => Promise<void>;
}

/**
 * ProfileForm - Form for creating or editing a Stripe profile.
 *
 * Features:
 * - Profile name and optional account ID
 * - Separate Test and Live API keys (password fields)
 * - Color picker for visual identification
 * - Validation and error handling
 * - Automatic toast notifications on success/failure
 */
const ProfileForm = ({ profile, onSubmit }: ProfileFormProps) => {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();

  const handleSubmit = async (values: ProfileFormValues) => {
    const name = values.name.trim();
    if (!name) {
      setNameError("Name is required");
      return;
    }

    const input: ProfileInput = {
      name,
      testApiKey: normalizeApiKey(values.testApiKey),
      liveApiKey: normalizeApiKey(values.liveApiKey),
      accountId: values.accountId.trim() || undefined,
      color: values.color,
    };

    try {
      await onSubmit(input);
      await showToast({
        style: Toast.Style.Success,
        title: profile ? "Profile Updated" : "Profile Created",
        message: name,
      });
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to save profile" });
    }
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={profile ? "Update Profile" : "Create Profile"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Profile Name"
        placeholder="My Business Account"
        defaultValue={profile?.name}
        error={nameError}
        onChange={() => nameError && setNameError(undefined)}
      />

      <Form.Separator />

      {profile && isDefaultProfile(profile) && (
        <Form.Description text="Keys set in the extension Preferences override these fields. Clear a key there to manage it here." />
      )}

      <Form.PasswordField
        id="testApiKey"
        title="Test API Key"
        placeholder="sk_test_..."
        defaultValue={profile?.testApiKey}
      />

      <Form.PasswordField
        id="liveApiKey"
        title="Live API Key"
        placeholder="sk_live_..."
        defaultValue={profile?.liveApiKey}
      />

      <Form.Separator />

      <Form.TextField
        id="accountId"
        title="Account ID (Optional)"
        placeholder="acct_..."
        defaultValue={profile?.accountId}
        info="For reference only - helps identify connected accounts"
      />

      <Form.Dropdown id="color" title="Color" defaultValue={profile?.color || PROFILE_COLORS[0].value}>
        {PROFILE_COLORS.map((color) => (
          <Form.Dropdown.Item key={color.value} value={color.value} title={color.name} />
        ))}
      </Form.Dropdown>

      <Form.Description text="Tip: You can get your API keys from the Stripe Dashboard under Developers > API Keys" />
    </Form>
  );
};

/**
 * Manage Profiles View - Create and manage multiple Stripe account profiles.
 *
 * Features:
 * - View all configured Stripe profiles
 * - Create, edit, and delete profiles
 * - Switch between profiles
 * - Color-coded profiles for easy identification
 * - Shows which API keys (Test/Live) are configured
 * - Indicates active profile with checkmark
 * - Quick copy actions for API keys
 * - Prevents deletion of last profile
 *
 * Useful for managing multiple Stripe accounts (e.g., different businesses, environments).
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
      message: `Are you sure you want to delete "${profile.name}"? This action cannot be undone.`,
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

  return (
    <List navigationTitle="Manage Stripe Accounts" searchBarPlaceholder="Search profiles...">
      <List.Section title="Profiles">
        {profiles.map((profile) => {
          const isActive = activeProfile?.id === profile.id;
          const hasTestKey = !!profile.testApiKey;
          const hasLiveKey = !!profile.liveApiKey;

          const accessories: List.Item.Accessory[] = [];
          if (hasTestKey) {
            accessories.push({ tag: { value: "Test", color: Color.Blue }, tooltip: maskApiKey(profile.testApiKey) });
          }
          if (hasLiveKey) {
            accessories.push({ tag: { value: "Live", color: Color.Green }, tooltip: maskApiKey(profile.liveApiKey) });
          }
          if (isActive) {
            accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Active" });
          }

          return (
            <List.Item
              key={profile.id}
              title={profile.name}
              subtitle={profile.accountId}
              icon={{ source: Icon.Circle, tintColor: profile.color ?? Color.SecondaryText }}
              accessories={accessories}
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
                  </ActionPanel.Section>
                  <ActionPanel.Section>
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
