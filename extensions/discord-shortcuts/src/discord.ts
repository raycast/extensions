export const dmsAppUrl = "discord://-/channels/@me";
export const dmsWebUrl = "https://discord.com/channels/@me";
export const settingsAppUrl = "discord://-/settings/account";
export const settingsWebUrl = "https://discord.com/settings/account";
export const voiceSettingsAppUrl = "discord://-/settings/voice";
export const voiceSettingsWebUrl = "https://discord.com/settings/voice";

export type DiscordTargetKind = "dm" | "channel" | "user" | "server" | "invite";
export type OpenMode = "app" | "web";

export type LaunchTarget = {
  kind: DiscordTargetKind;
  target: string;
  appUrl: string;
  webUrl: string;
};

export const dmHint = "Paste a DM or group chat link (discord.com/channels/@me/…), @me/<id>, or a 15–22 digit ID.";

export const channelHint =
  "Paste a server channel link (discord.com/channels/<server>/<channel>) or <server>/<channel> IDs.";

export const userHint = "Paste a user link (discord.com/users/<id>), user:<id>, or a 15–22 digit User ID.";

export const serverHint =
  "Paste a server link (discord.com/channels/<server>), server:<id>, or a 15–22 digit Server ID.";

export const inviteHint =
  "Paste an invite link (discord.gg/… or discord.com/invite/…), invite:<code>, or an invite code.";

export const launchHint =
  "Enter a saved nickname, Discord link, invite link, server/channel IDs, or a DM snowflake ID.";

const discordUrlPrefix =
  "(?:discord:\\/\\/(?:(?:-|(?:(?:www|ptb|canary)\\.)?discord(?:app)?\\.com)\\/)?|(?:https?:\\/\\/)?(?:(?:www|ptb|canary)\\.)?discord(?:app)?\\.com\\/)";

const dmUrlPattern = new RegExp(`^${discordUrlPrefix}channels\\/@me\\/(\\d+)(?:\\/\\d+)?\\/?(?:[?#].*)?$`, "i");

const shortDmPattern = /^(?:@me\/|dm:)(\d+)(?:\/\d+)?\/?(?:[?#].*)?$/i;

const channelUrlPattern = new RegExp(`^${discordUrlPrefix}channels\\/(\\d+)\\/(\\d+)(?:\\/\\d+)?\\/?(?:[?#].*)?$`, "i");

const shortChannelPattern = /^(\d+)\/(\d+)(?:\/\d+)?\/?(?:[?#].*)?$/;

const userUrlPattern = new RegExp(`^${discordUrlPrefix}users\\/(\\d+)\\/?(?:[?#].*)?$`, "i");

const shortUserPattern = /^user:(\d+)$/i;

const serverUrlPattern = new RegExp(`^${discordUrlPrefix}channels\\/(\\d+)\\/?(?:[?#].*)?$`, "i");

const shortServerPattern = /^(?:server|guild):(\d+)$/i;

const discordGgPattern = /^(?:https?:\/\/)?(?:www\.)?discord\.gg\/(?:invite\/)?([A-Za-z0-9-]+)\/?(?:[?#].*)?$/i;

const inviteUrlPattern = new RegExp(`^${discordUrlPrefix}invite\\/([A-Za-z0-9-]+)\\/?(?:[?#].*)?$`, "i");

const shortInvitePattern = /^invite:([A-Za-z0-9-]+)$/i;

export function isValidSnowflake(candidate: string): boolean {
  return /^\d{15,22}$/.test(candidate);
}

export function isValidInviteCode(candidate: string): boolean {
  return /^[A-Za-z0-9-]{2,64}$/.test(candidate);
}

export function normalizeDmTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const match = raw.match(dmUrlPattern) ?? raw.match(shortDmPattern);
  const candidate = match?.[1] ?? raw;
  return isValidSnowflake(candidate) ? candidate : undefined;
}

export function normalizeChannelTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const match = raw.match(channelUrlPattern) ?? raw.match(shortChannelPattern);
  if (!match) return undefined;
  const [, guildId, channelId] = match;
  if (!isValidSnowflake(guildId) || !isValidSnowflake(channelId)) {
    return undefined;
  }
  return `${guildId}/${channelId}`;
}

export function normalizeUserTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const match = raw.match(userUrlPattern) ?? raw.match(shortUserPattern);
  const candidate = match?.[1] ?? raw;
  return isValidSnowflake(candidate) ? candidate : undefined;
}

export function normalizeServerTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const match = raw.match(serverUrlPattern) ?? raw.match(shortServerPattern);
  const candidate = match?.[1] ?? raw;
  return isValidSnowflake(candidate) ? candidate : undefined;
}

export function normalizeInviteTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const match = raw.match(discordGgPattern) ?? raw.match(inviteUrlPattern) ?? raw.match(shortInvitePattern);
  const candidate = match?.[1] ?? raw;
  return isValidInviteCode(candidate) ? candidate : undefined;
}

export function normalizeTarget(kind: DiscordTargetKind, value: string | undefined): string | undefined {
  switch (kind) {
    case "dm":
      return normalizeDmTarget(value);
    case "channel":
      return normalizeChannelTarget(value);
    case "user":
      return normalizeUserTarget(value);
    case "server":
      return normalizeServerTarget(value);
    case "invite":
      return normalizeInviteTarget(value);
  }
}

export function isValidTarget(kind: DiscordTargetKind, target: string): boolean {
  if (kind === "channel") {
    const parts = target.split("/");
    return parts.length === 2 && isValidSnowflake(parts[0]) && isValidSnowflake(parts[1]);
  }
  if (kind === "invite") {
    return isValidInviteCode(target);
  }
  return isValidSnowflake(target);
}

export function targetAppUrl(kind: DiscordTargetKind, target: string): string {
  switch (kind) {
    case "dm":
      return `discord://-/channels/@me/${target}`;
    case "channel":
      return `discord://-/channels/${target}`;
    case "user":
      return `discord://-/users/${target}`;
    case "server":
      return `discord://-/channels/${target}`;
    case "invite":
      return `discord://-/invite/${target}`;
  }
}

export function targetWebUrl(kind: DiscordTargetKind, target: string): string {
  switch (kind) {
    case "dm":
      return `https://discord.com/channels/@me/${target}`;
    case "channel":
      return `https://discord.com/channels/${target}`;
    case "user":
      return `https://discord.com/users/${target}`;
    case "server":
      return `https://discord.com/channels/${target}`;
    case "invite":
      return `https://discord.com/invite/${target}`;
  }
}

export function buildLaunchTarget(kind: DiscordTargetKind, target: string): LaunchTarget {
  return {
    kind,
    target,
    appUrl: targetAppUrl(kind, target),
    webUrl: targetWebUrl(kind, target),
  };
}

/** Recognize an unambiguous Discord URL or prefixed target (excludes bare snowflakes). */
export function detectExplicitTarget(
  value: string | undefined,
): { kind: DiscordTargetKind; target: string } | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const dmMatch = raw.match(dmUrlPattern) ?? raw.match(shortDmPattern);
  if (dmMatch && isValidSnowflake(dmMatch[1])) {
    return { kind: "dm", target: dmMatch[1] };
  }

  const channelMatch = raw.match(channelUrlPattern) ?? raw.match(shortChannelPattern);
  if (channelMatch && isValidSnowflake(channelMatch[1]) && isValidSnowflake(channelMatch[2])) {
    return { kind: "channel", target: `${channelMatch[1]}/${channelMatch[2]}` };
  }

  const userMatch = raw.match(userUrlPattern) ?? raw.match(shortUserPattern);
  if (userMatch && isValidSnowflake(userMatch[1])) {
    return { kind: "user", target: userMatch[1] };
  }

  const serverMatch = raw.match(serverUrlPattern) ?? raw.match(shortServerPattern);
  if (serverMatch && isValidSnowflake(serverMatch[1])) {
    return { kind: "server", target: serverMatch[1] };
  }

  const inviteMatch = raw.match(discordGgPattern) ?? raw.match(inviteUrlPattern) ?? raw.match(shortInvitePattern);
  if (inviteMatch && isValidInviteCode(inviteMatch[1])) {
    return { kind: "invite", target: inviteMatch[1] };
  }

  return undefined;
}

/** Resolve a typed query to Discord app and web links (no nickname lookup). */
export function resolveDirectTarget(value: string | undefined): LaunchTarget | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;

  const explicit = detectExplicitTarget(raw);
  if (explicit) return buildLaunchTarget(explicit.kind, explicit.target);

  if (isValidSnowflake(raw)) return buildLaunchTarget("dm", raw);
  return undefined;
}

export function kindLabel(kind: DiscordTargetKind): string {
  switch (kind) {
    case "dm":
      return "DM";
    case "channel":
      return "Channel";
    case "user":
      return "User";
    case "server":
      return "Server";
    case "invite":
      return "Invite";
  }
}

export function formatTargetSummary(kind: DiscordTargetKind, target: string): string {
  switch (kind) {
    case "dm":
      return `dm ${target}`;
    case "channel": {
      const [guildId, channelId] = target.split("/");
      return `#${channelId} · ${guildId}`;
    }
    case "user":
      return `user ${target}`;
    case "server":
      return `server ${target}`;
    case "invite":
      return `discord.gg/${target}`;
  }
}

export function targetHint(kind: DiscordTargetKind): string {
  switch (kind) {
    case "dm":
      return dmHint;
    case "channel":
      return channelHint;
    case "user":
      return userHint;
    case "server":
      return serverHint;
    case "invite":
      return inviteHint;
  }
}
