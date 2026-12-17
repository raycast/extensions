import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  Image,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useFetch, useForm } from "@raycast/utils";
import { useState } from "react";
import {
  API_BASE_URL,
  MissingApiToken,
  Space,
  SpaceFormValues,
  SpaceInvite,
  SpaceMember,
  apiHeaders,
  createSpace,
  createSpaceInvite,
  deleteSpace,
  getApiToken,
  parseJsonResponse,
  removeSpaceMember,
  revokeSpaceInvite,
  spaceInviteUrl,
  updateSpace,
} from "./api";
import { useCurrentUser, useSpaces } from "./hooks";
import { primaryShortcut } from "./shortcuts";

export default function Command() {
  const apiToken = getApiToken();

  if (!apiToken) {
    return <MissingApiToken />;
  }

  return <SpacesList apiToken={apiToken} />;
}

function SpacesList({ apiToken }: { apiToken: string }) {
  const { push } = useNavigation();
  const { data: spaces = [], isLoading, error, revalidate } = useSpaces(apiToken);
  const { data: currentUser } = useCurrentUser(apiToken);

  const createAction = (
    <Action
      title="Create Space"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => push(<SpaceForm apiToken={apiToken} onSaved={revalidate} />)}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search spaces">
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Spaces"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Layers}
          title="No Spaces"
          description="Create a Space to share entries, channels, and tags with up to ten people."
          actions={<ActionPanel>{createAction}</ActionPanel>}
        />
      )}

      {spaces.map((space) => {
        const isOwner = space.role === "owner";

        return (
          <List.Item
            key={space.id}
            icon={{ source: Icon.Layers, tintColor: space.color }}
            title={space.name}
            subtitle={isOwner ? "Owner" : "Member"}
            accessories={[
              {
                icon: Icon.Person,
                text: `${space.memberCount}/${space.memberLimit}`,
                tooltip: space.memberCount === 1 ? "Only you, so the Space is private" : "Members",
              },
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title="Show Members"
                    icon={Icon.PersonLines}
                    onAction={() =>
                      push(
                        <SpaceMembers
                          apiToken={apiToken}
                          space={space}
                          currentUserId={currentUser?.id}
                          onChanged={revalidate}
                        />,
                      )
                    }
                  />
                  {isOwner ? (
                    <>
                      <Action
                        title="Edit Space"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        onAction={() => push(<SpaceForm apiToken={apiToken} space={space} onSaved={revalidate} />)}
                      />
                      <Action
                        title="Invite by Email"
                        icon={Icon.Envelope}
                        shortcut={primaryShortcut("i")}
                        onAction={() => push(<InviteForm apiToken={apiToken} space={space} />)}
                      />
                      <Action
                        title="Copy Invite Link"
                        icon={Icon.Link}
                        shortcut={primaryShortcut("c", true)}
                        onAction={() => copyInviteLink(apiToken, space)}
                      />
                    </>
                  ) : null}
                  {createAction}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {isOwner ? (
                    <Action
                      title="Delete Space"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDeleteSpace(apiToken, space, revalidate)}
                    />
                  ) : currentUser ? (
                    <Action
                      title="Leave Space"
                      icon={Icon.Logout}
                      style={Action.Style.Destructive}
                      onAction={() => handleLeaveSpace(apiToken, space, currentUser.id, revalidate)}
                    />
                  ) : null}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function SpaceForm({ apiToken, space, onSaved }: { apiToken: string; space?: Space; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<SpaceFormValues>({
    initialValues: { name: space?.name ?? "", color: space?.color ?? "#8fd3c7" },
    validation: { name: FormValidation.Required },
    async onSubmit(values) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: space ? "Updating Space" : "Creating Space",
      });

      try {
        if (space) {
          await updateSpace(apiToken, space.id, values);
        } else {
          await createSpace(apiToken, values);
        }

        toast.style = Toast.Style.Success;
        toast.title = space ? "Space updated" : "Space created";
        onSaved();
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = space ? "Could not update Space" : "Could not create Space";
        toast.message = error instanceof Error ? error.message : undefined;
      }
    },
  });

  return (
    <Form
      navigationTitle={space ? `Edit ${space.name}` : "Create Space"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={space ? "Save Space" : "Create Space"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {space ? null : (
        <Form.Description text="Creating a Space requires Notaday Pro. People you invite can join with any account." />
      )}
      <Form.TextField title="Name" placeholder="Job" autoFocus {...itemProps.name} />
      <Form.TextField title="Color" placeholder="#8fd3c7" {...itemProps.color} />
    </Form>
  );
}

function InviteForm({ apiToken, space }: { apiToken: string; space: Space }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ email: string }>({
    initialValues: { email: "" },
    validation: {
      email: (value) => (/^\S+@\S+\.\S+$/.test(value?.trim() ?? "") ? undefined : "Enter a valid email address"),
    },
    async onSubmit({ email }) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending invite" });

      try {
        const invite = await createSpaceInvite(apiToken, space.id, email);
        toast.style = Toast.Style.Success;
        toast.title = invite.emailSent === false ? "Invite created, but the email was not sent" : "Invite sent";
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not invite";
        toast.message = error instanceof Error ? error.message : undefined;
      }
    },
  });

  return (
    <Form
      navigationTitle={`Invite to ${space.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Invite" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Email" placeholder="name@example.com" autoFocus {...itemProps.email} />
      <Form.Description text={`${space.memberCount} of ${space.memberLimit} places are taken.`} />
    </Form>
  );
}

function SpaceMembers({
  apiToken,
  space,
  currentUserId,
  onChanged,
}: {
  apiToken: string;
  space: Space;
  currentUserId?: string;
  onChanged: () => void;
}) {
  const { pop } = useNavigation();
  const isOwner = space.role === "owner";
  const [members, setMembers] = useState(space.members);
  const {
    data: invites = [],
    isLoading,
    revalidate: revalidateInvites,
  } = useFetch<SpaceInvite[], SpaceInvite[]>(`${API_BASE_URL}/workspaces/${space.id}/invites`, {
    execute: isOwner,
    headers: apiHeaders(apiToken),
    parseResponse: parseJsonResponse<SpaceInvite[]>,
    initialData: [],
  });

  async function handleRemove(member: SpaceMember) {
    const confirmed = await confirmAlert({
      title: `Remove ${member.name}?`,
      message: `${member.name} loses access to ${space.name}. What they created stays in the Space, and their assignments end.`,
      primaryAction: { title: "Remove Member", style: Alert.ActionStyle.Destructive },
    });

    if (!confirmed) {
      return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: "Removing member" });

    try {
      await removeSpaceMember(apiToken, space.id, member.userId);
      setMembers((current) => current.filter((item) => item.userId !== member.userId));
      toast.style = Toast.Style.Success;
      toast.title = "Member removed";
      onChanged();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not remove member";
      toast.message = error instanceof Error ? error.message : undefined;
    }
  }

  async function handleRevoke(invite: SpaceInvite) {
    const confirmed = await confirmAlert({
      title: "Revoke this invite?",
      message:
        invite.kind === "link"
          ? "The link stops working for everyone who has it. A new link has a different address."
          : `${invite.email} can no longer join with this invitation.`,
      primaryAction: { title: "Revoke Invite", style: Alert.ActionStyle.Destructive },
    });

    if (!confirmed) {
      return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: "Revoking invite" });

    try {
      await revokeSpaceInvite(apiToken, space.id, invite.id);
      toast.style = Toast.Style.Success;
      toast.title = "Invite revoked";
      revalidateInvites();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not revoke invite";
      toast.message = error instanceof Error ? error.message : undefined;
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${space.name} Members`}
      searchBarPlaceholder="Search members and invites"
    >
      <List.Section title="Members" subtitle={`${members.length}/${space.memberLimit}`}>
        {members.map((member) => (
          <List.Item
            key={member.userId}
            icon={member.picture ? { source: member.picture, mask: Image.Mask.Circle } : Icon.Person}
            title={member.name}
            subtitle={member.userId === currentUserId ? "You" : undefined}
            accessories={[{ text: member.role === "owner" ? "Owner" : "Member" }]}
            actions={
              <ActionPanel>
                {isOwner && member.role !== "owner" ? (
                  <Action
                    title="Remove Member"
                    icon={Icon.RemovePerson}
                    style={Action.Style.Destructive}
                    onAction={() => handleRemove(member)}
                  />
                ) : null}
                {!isOwner && member.userId === currentUserId ? (
                  <Action
                    title="Leave Space"
                    icon={Icon.Logout}
                    style={Action.Style.Destructive}
                    onAction={() => handleLeaveSpace(apiToken, space, member.userId, onChanged, pop)}
                  />
                ) : null}
                {isOwner ? (
                  <Action
                    title="Copy Invite Link"
                    icon={Icon.Link}
                    onAction={async () => {
                      if (await copyInviteLink(apiToken, space)) {
                        revalidateInvites();
                      }
                    }}
                  />
                ) : null}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {isOwner && invites.length > 0 ? (
        <List.Section title="Open Invites">
          {invites.map((invite) => (
            <List.Item
              key={invite.id}
              icon={invite.kind === "email" ? Icon.Envelope : Icon.Link}
              title={invite.email ?? "Invite link"}
              accessories={[{ date: new Date(invite.expiresAt), tooltip: "Expires" }]}
              actions={
                <ActionPanel>
                  {invite.token ? (
                    <Action.CopyToClipboard title="Copy Invite Link" content={spaceInviteUrl(invite.token)} concealed />
                  ) : null}
                  <Action
                    title="Revoke Invite"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    onAction={() => handleRevoke(invite)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

async function copyInviteLink(apiToken: string, space: Space): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Creating invite link" });

  try {
    const invite = await createSpaceInvite(apiToken, space.id);
    if (!invite.token) {
      throw new Error("The Notaday API returned no invite link.");
    }

    await Clipboard.copy(spaceInviteUrl(invite.token), { concealed: true });
    toast.style = Toast.Style.Success;
    toast.title = "Invite link copied";
    toast.message = `Anyone with the link can join ${space.name}.`;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not create invite link";
    toast.message = error instanceof Error ? error.message : undefined;
    return false;
  }
}

async function handleDeleteSpace(apiToken: string, space: Space, revalidate: () => void) {
  const confirmed = await confirmAlert({
    title: `Delete ${space.name}?`,
    message: "Everything in it returns to the personal space of whoever created it. Members lose access.",
    primaryAction: { title: "Delete Space", style: Alert.ActionStyle.Destructive },
  });

  if (!confirmed) {
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting Space" });

  try {
    await deleteSpace(apiToken, space.id);
    toast.style = Toast.Style.Success;
    toast.title = "Space deleted";
    revalidate();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not delete Space";
    toast.message = error instanceof Error ? error.message : undefined;
  }
}

async function handleLeaveSpace(
  apiToken: string,
  space: Space,
  userId: string,
  revalidate: () => void,
  onLeft?: () => void,
) {
  const confirmed = await confirmAlert({
    title: `Leave ${space.name}?`,
    message: "You lose access to its entries, channels, and tags until someone invites you again.",
    primaryAction: { title: "Leave Space", style: Alert.ActionStyle.Destructive },
  });

  if (!confirmed) {
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Leaving Space" });

  try {
    await removeSpaceMember(apiToken, space.id, userId);
    toast.style = Toast.Style.Success;
    toast.title = `You left ${space.name}`;
    revalidate();
    onLeft?.();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not leave Space";
    toast.message = error instanceof Error ? error.message : undefined;
  }
}
