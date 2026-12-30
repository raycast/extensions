import { useRef } from "react";
import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fourPda } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import {
  buildKeyValueTable,
  buildMarkdownTable,
  escapeMarkdownText,
  formatCount,
  modShortcut,
  sanitizeMarkdownForRaycast,
} from "../lib/markdown";
import { FORUM_BASE } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";
import { DevDbDeviceView } from "./NewsAndDeviceViews";
import { CreateQmsThreadForm } from "./QmsViews";
import { ReputationForm } from "./TopicForms";

interface UserProfileViewProps {
  userId: number;
  initialUsername?: string;
}

/** Pushed detail view displaying a 4PDA user's public profile, devices, and stats. */
export function UserProfileView({ userId, initialUsername }: UserProfileViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, error, isLoading, revalidate } = usePromise(
    async (uid: number) => {
      const profile = await fourPda.getUserProfile(uid, abortable.current?.signal);
      return { key: uid, profile };
    },
    [userId],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load User Profile",
      },
    },
  );

  const profile = data?.key === userId ? data.profile : undefined;
  const profileUrl = profile?.url || `${FORUM_BASE}?showuser=${userId}`;
  const displayName = profile?.username || initialUsername || `User #${userId}`;

  let markdown: string;
  if (error && !profile) {
    const info = getErrorDescription(error);
    markdown = `# ${escapeMarkdownText(info.title)}\n\n${escapeMarkdownText(info.message)}`;
  } else if (!profile) {
    markdown = `# ${escapeMarkdownText(displayName)}\n\n_Loading 4PDA profile..._`;
  } else {
    const blocks: string[] = [`# ${escapeMarkdownText(profile.username)}`];

    if (profile.status) {
      blocks.push(`> ${escapeMarkdownText(profile.status)}`);
    }

    const statsRows: Array<[string, string]> = [];
    if (profile.forum_reputation !== undefined) {
      statsRows.push(["Forum Reputation", formatCount(profile.forum_reputation)]);
    }
    if (profile.forum_posts !== undefined) {
      statsRows.push(["Forum Posts", formatCount(profile.forum_posts)]);
    }
    if (profile.forum_topics !== undefined) {
      statsRows.push(["Forum Topics", formatCount(profile.forum_topics)]);
    }
    if (profile.site_karma !== undefined) {
      statsRows.push(["Site Karma", formatCount(profile.site_karma)]);
    }
    if (profile.site_comments !== undefined) {
      statsRows.push(["Site Comments", formatCount(profile.site_comments)]);
    }
    if (statsRows.length > 0) {
      blocks.push("## Activity", buildKeyValueTable(statsRows, "Metric", "Value"));
    }

    if (profile.devices && profile.devices.length > 0) {
      blocks.push(
        "## Devices",
        buildMarkdownTable(
          ["Device", "DevDB Link"],
          profile.devices.map((d) => [escapeMarkdownText(d.name), `[Open DevDB](${d.url})`]),
        ),
      );
    }

    if (profile.about) {
      blocks.push("## About", sanitizeMarkdownForRaycast(profile.about));
    }

    if (profile.signature) {
      blocks.push("## Signature", sanitizeMarkdownForRaycast(profile.signature));
    }

    markdown = blocks.join("\n\n");
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Profile · ${displayName}`}
      markdown={markdown}
      metadata={
        profile ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Username" text={profile.username} />
            <Detail.Metadata.Label title="User ID" text={String(profile.user_id)} />
            {profile.group && <Detail.Metadata.Label title="Group" text={profile.group} />}
            {profile.reg_date && <Detail.Metadata.Label title="Registered" text={profile.reg_date} />}
            {profile.last_seen && <Detail.Metadata.Label title="Last Seen" text={profile.last_seen} />}
            {profile.city && <Detail.Metadata.Label title="City" text={profile.city} />}
            {profile.gender && <Detail.Metadata.Label title="Gender" text={profile.gender} />}
            {profile.birthday && <Detail.Metadata.Label title="Birthday" text={profile.birthday} />}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link title="4PDA Profile" target={profileUrl} text="Open on 4pda.to" />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Profile">
            <Action.OpenInBrowser title="Open Profile in Browser" url={profileUrl} />
            <Action.CopyToClipboard
              title="Copy Profile URL"
              content={profileUrl}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {profile?.devices && profile.devices.length > 0 && profile.devices[0].slug && (
              <Action.Push
                title={`View ${profile.devices[0].name} Specs`}
                icon={Icon.Mobile}
                target={<DevDbDeviceView slug={profile.devices[0].slug} initialTitle={profile.devices[0].name} />}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Community">
            <Action.Push
              title="Change User Reputation"
              icon={Icon.Star}
              shortcut={modShortcut(["shift"], "r")}
              target={<ReputationForm userId={userId} username={displayName} onSubmitted={revalidate} />}
            />
            <Action.Push
              title="Send QMS Message"
              icon={Icon.Envelope}
              shortcut={modShortcut(["shift"], "n")}
              target={<CreateQmsThreadForm initialUsername={profile?.username} />}
            />
          </ActionPanel.Section>
          <ExtensionActionSection onRefresh={revalidate} webUrl={profileUrl} />
        </ActionPanel>
      }
    />
  );
}
