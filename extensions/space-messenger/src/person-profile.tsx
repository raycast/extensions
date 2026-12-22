import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { isAvatarUrl } from "./avatars";
import { ManageConnectionAction } from "./connection";
import { chatLink, personName, plainTextMarkdown } from "./presentation";
import { useProfileAvatar } from "./profile-avatar";
import { errorMessage, Person, WebexClient } from "./webex";

const presenceLabels = new Map([
  ["active", { text: "Active", color: "#289F79" }],
  ["inactive", { text: "Inactive", color: "#868C97" }],
  ["call", { text: "In a Call", color: "#E14F61" }],
  ["meeting", { text: "In a Meeting", color: "#E14F61" }],
  ["presenting", { text: "Presenting", color: "#E14F61" }],
  ["donotdisturb", { text: "Do Not Disturb", color: "#E14F61" }],
  ["outofoffice", { text: "Out of Office", color: "#A777F1" }],
]);

type ProfileProps = Readonly<{ person: Person; webex: WebexClient; photo?: string }>;

export function ViewProfileAction(props: ProfileProps) {
  return <Action.Push title="View Profile" icon={Icon.PersonCircle} target={<PersonProfile {...props} />} />;
}

function PersonProfile({ person, webex, photo }: ProfileProps) {
  const request = useRef<AbortController>(null);
  const {
    data: profile,
    error,
    isLoading,
    revalidate,
  } = usePromise((personId: string) => webex.getPerson(personId, request.current?.signal), [person.id], {
    abortable: request,
    onError: () => {
      // The profile shows request errors inline.
    },
  });
  const displayName = typeof profile?.displayName === "string" ? profile.displayName : undefined;
  const emails = Array.isArray(profile?.emails) ? profile.emails.filter((email) => typeof email === "string") : [];
  const addresses = emails.length ? emails : (person.emails ?? []);
  const name = personName({ id: person.id, displayName: displayName || person.displayName, emails: addresses });
  const avatar = profile?.avatar ?? person.avatar;
  const picture = photo ?? (isAvatarUrl(avatar) ? avatar : undefined);
  const status = typeof profile?.status === "string" ? presenceLabels.get(profile.status.toLowerCase()) : undefined;
  const avatarMarkdown = useProfileAvatar(name, picture, status?.color);
  const title = typeof profile?.title === "string" && profile.title.trim();
  const department = typeof profile?.department === "string" && profile.department.trim();
  const markdown = [
    avatarMarkdown,
    `# ${plainTextMarkdown(name)}`,
    title && plainTextMarkdown(title),
    department && `**Department:** ${plainTextMarkdown(department)}`,
    !isLoading && error && plainTextMarkdown(errorMessage(error)),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle="Webex Profile"
      markdown={markdown}
      isLoading={isLoading}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Presence"
            text={isLoading ? "Checking…" : (status?.text ?? "Unavailable")}
            icon={!isLoading && status ? { source: Icon.CircleFilled, tintColor: status.color } : undefined}
          />
          {typeof profile?.nickName === "string" && profile.nickName && profile.nickName !== name && (
            <Detail.Metadata.Label title="Nickname" text={profile.nickName} />
          )}
          {addresses.length > 0 && <Detail.Metadata.Label title="Email" text={addresses.join(", ")} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Refresh Profile" icon={Icon.ArrowClockwise} onAction={revalidate} />
          {addresses[0] && <Action.Open title="Open Chat" target={chatLink(addresses[0])} icon={Icon.AppWindow} />}
          <ManageConnectionAction />
        </ActionPanel>
      }
    />
  );
}
