import {
  Action,
  ActionPanel,
  Detail,
  environment,
  Icon,
  Keyboard,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  type Emoji,
  type UserAbout,
  describeError,
  getCoinBalance,
  getUserAbout,
} from "../lib/api";
import {
  AuthError,
  type CurrentUser,
  type UserAttributes,
  getCurrentUser,
} from "../lib/auth";
import { getCachedAvatar, loadCircularAvatars } from "../lib/avatars";
import { SITE_URL } from "../lib/constants";
import {
  PRO_ICON_URL,
  authorRoleTag,
  escapeHtml,
  formatDateTime,
  formatDateOnly,
  renderAuthorMarkdown,
  renderAvatar,
  renderMarkdown,
} from "../lib/format";
import { UI } from "../lib/strings";
import type { AuthState } from "../lib/use-auth";
import { FullscreenLoadingView } from "./fullscreen-loading";

interface ProfileViewProps {
  auth: AuthState;
}

const PROFILE_AVATAR_SIZE = 64;
const HTML_TAG_PATTERN = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/g;
const TRANSPARENT_IMAGE = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>').toString("base64")}`;
const CLEAR_FIX = `<img src="${TRANSPARENT_IMAGE}" width="1" height="1" alt="" style="display:block;clear:both;width:1px;height:1px;opacity:0;" />`;

const ATTRIBUTE_SERIES: Array<{
  label: string;
  key: keyof UserAttributes;
}> = [
  { label: UI.profile.attributeWealth, key: "karma_attr" },
  { label: UI.profile.attributeExperience, key: "experience_attr" },
  { label: UI.profile.attributeCharm, key: "charm_attr" },
  { label: UI.profile.attributeLuck, key: "luck_attr" },
  { label: UI.profile.attributeDiligence, key: "diligence_attr" },
  { label: UI.profile.attributeCraft, key: "craft_attr" },
];

function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&");
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat(UI.locale).format(value);
}

function profileRoleTag(role: string | undefined): string | undefined {
  if (!role || role === "user") return undefined;
  if (role === "moderator") return "Moderator";
  return authorRoleTag(role) ?? role;
}

function attributeNumber(value: string | number | undefined): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(10, Math.max(0, parsed));
}

function renderAttributeRadar(
  attributes: UserAttributes | null | undefined,
): string {
  if (
    !attributes ||
    !ATTRIBUTE_SERIES.some(({ key }) => attributes[key] !== undefined)
  ) {
    return "";
  }

  const values = ATTRIBUTE_SERIES.map(({ key }) =>
    attributeNumber(attributes[key]),
  );
  const dark = environment.appearance === "dark";
  const accent = dark ? "#B99CFF" : "#8023FF";
  const gridColor = dark ? "#45454E" : "#D9D9E2";
  const axisColor = dark ? "#5A5A66" : "#C5C5D0";
  const labelColor = dark ? "#D7D7E0" : "#50505C";
  const dotStroke = dark ? "#25252B" : "#FFFFFF";
  const width = 340;
  const height = 228;
  const centerX = 170;
  const centerY = 112;
  const radius = 62;
  const labelRadius = 90;

  const point = (index: number, distance: number) => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 3;
    return {
      x: centerX + distance * Math.cos(angle),
      y: centerY + distance * Math.sin(angle),
    };
  };
  const toPointString = (distance: number) =>
    ATTRIBUTE_SERIES.map((_, index) => {
      const current = point(index, distance);
      return `${current.x.toFixed(1)},${current.y.toFixed(1)}`;
    }).join(" ");

  const grid = [2, 4, 6, 8, 10]
    .map(
      (level) =>
        `<polygon points="${toPointString(radius * (level / 10))}" fill="none" stroke="${gridColor}" stroke-width="1"/>`,
    )
    .join("");
  const axes = ATTRIBUTE_SERIES.map((_, index) => {
    const current = point(index, radius);
    return `<line x1="${centerX}" y1="${centerY}" x2="${current.x.toFixed(1)}" y2="${current.y.toFixed(1)}" stroke="${axisColor}" stroke-width="1"/>`;
  }).join("");
  const dataPoints = values.map((value, index) =>
    point(index, radius * (value / 10)),
  );
  const dataPolygon = dataPoints
    .map((current) => `${current.x.toFixed(1)},${current.y.toFixed(1)}`)
    .join(" ");
  const dots = dataPoints
    .map(
      (current) =>
        `<circle cx="${current.x.toFixed(1)}" cy="${current.y.toFixed(1)}" r="3" fill="${accent}" stroke="${dotStroke}" stroke-width="1.5"/>`,
    )
    .join("");
  const labels = ATTRIBUTE_SERIES.map(({ label }, index) => {
    const current = point(index, labelRadius);
    const anchor =
      current.x > centerX + 4
        ? "start"
        : current.x < centerX - 4
          ? "end"
          : "middle";
    const offsetY =
      current.y < centerY - 30 ? 0 : current.y > centerY + 30 ? 12 : 4;
    return `<text x="${current.x.toFixed(1)}" y="${(current.y + offsetY).toFixed(1)}" text-anchor="${anchor}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif" font-size="11" font-weight="500" fill="${labelColor}">${escapeHtml(label)} ${values[index]}</text>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(UI.profile.attributesTitle)}">${grid}${axes}<polygon points="${dataPolygon}" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="2" stroke-linejoin="round"/>${dots}${labels}</svg>`;
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return `<img src="${source}" width="${width}" height="${height}" alt="${escapeHtml(UI.profile.attributesTitle)}" align="right" style="float:right;margin:0 0 8px 16px;width:${width}px;height:${height}px;object-fit:contain;" />`;
}

function aboutEmojiList(about: UserAbout): Emoji[] {
  return Object.entries(about.emojiMap ?? {}).map(([code, imgUrl]) => ({
    id: code,
    code: code.startsWith(":") ? code : `:${code}:`,
    name: code.replace(/^:|:$/g, ""),
    img_url: imgUrl,
  }));
}

function renderAboutContent(about: UserAbout): string {
  const content = about.content?.trim();
  if (!content) return "";

  const values = about.achievement_count ?? {};
  const replaced = content.replace(
    /\{\{([A-Za-z0-9_]+)\}\}/g,
    (_match, key: string) => {
      const value = values[key.toLowerCase()];
      return escapeMarkdown(value === undefined ? "0" : String(value));
    },
  );
  const cleaned = replaced
    .replace(HTML_TAG_PATTERN, "")
    .replace(
      /^\s*\[(?:carousel|hero|collapse|radial-progress|progress|text-rotate):.*\]\s*$/gm,
      "",
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return renderMarkdown(cleaned, aboutEmojiList(about));
}

function buildProfileMarkdown(
  user: CurrentUser,
  avatarSource: string | undefined,
  proSource: string | undefined,
  about: UserAbout | null,
  coinBalance: number | undefined,
  error: string | undefined,
): string {
  const roleTag = profileRoleTag(user.role);
  const author = renderAuthorMarkdown(user, {
    includeLevel: false,
    tags: roleTag ? [roleTag] : [],
    showIcons: true,
    nameSize: 18,
  });
  const avatar = renderAvatar(
    user,
    PROFILE_AVATAR_SIZE,
    avatarSource,
    true,
    proSource,
    "left",
  );
  const radar = renderAttributeRadar(user.user_attributes);
  const lines: string[] = [];

  if (error) {
    lines.push(`> **${UI.profile.refreshFailed}**: ${error}`, "");
  }

  lines.push(`${radar}${avatar} ${author}`, "");

  const followCounts = [
    typeof user.following_count === "number"
      ? UI.profile.followingCount(user.following_count)
      : undefined,
    typeof user.follower_count === "number"
      ? UI.profile.followersCount(user.follower_count)
      : undefined,
  ].filter((value): value is string => Boolean(value));
  if (followCounts.length > 0) {
    lines.push(`**${followCounts.join(" · ")}**`, "");
  }

  const meta: string[] = [];
  if (user.user_number) meta.push(UI.profile.userNumber(user.user_number));
  if (typeof user.level === "number") meta.push(`Lv.${user.level}`);
  if (user.created_at) {
    meta.push(UI.profile.joinedAt(formatDateOnly(user.created_at)));
  }
  if (meta.length > 0) lines.push(meta.join(" · "), "");
  lines.push(CLEAR_FIX, "");

  const displayName = user.display_name?.trim();
  if (displayName && displayName !== user.username) {
    lines.push(
      `- ${UI.profile.displayName}: ${escapeMarkdown(displayName)}`,
      "",
    );
  }

  if (about) {
    const intro = renderAboutContent(about);
    if (intro) {
      lines.push("", `## ${UI.profile.introduction}`, "", intro);
      const aboutMeta: string[] = [];
      if (typeof about.is_public === "boolean") {
        aboutMeta.push(
          about.is_public ? UI.profile.aboutPublic : UI.profile.aboutPrivate,
        );
      }
      if (about.updated_at) {
        aboutMeta.push(
          UI.profile.aboutUpdated(formatDateTime(about.updated_at)),
        );
      }
      if (aboutMeta.length > 0) {
        lines.push("", `_${aboutMeta.join(" · ")}_`);
      }
    }
  }

  const stats = [
    typeof user.post_count === "number"
      ? `${UI.profile.posts} ${formatNumber(user.post_count)}`
      : undefined,
    typeof user.comment_count === "number"
      ? `${UI.profile.comments} ${formatNumber(user.comment_count)}`
      : undefined,
    typeof coinBalance === "number"
      ? `${UI.profile.coinBalance} ${formatNumber(coinBalance)}`
      : undefined,
    typeof user.home_view === "number"
      ? `${UI.profile.homeViews} ${formatNumber(user.home_view)}`
      : undefined,
  ].filter((value): value is string => Boolean(value));
  if (stats.length > 0) {
    lines.push(`## ${UI.profile.communityData}`, "", stats.join(" · "), "");
  }

  return lines.join("\n");
}

export function ProfileView({ auth }: ProfileViewProps) {
  const [user, setUser] = useState<CurrentUser | undefined>(auth.user);
  const [about, setAbout] = useState<UserAbout | null>(null);
  const [coinBalance, setCoinBalance] = useState<number>();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const [avatarSources, setAvatarSources] = useState<Record<string, string>>(
    {},
  );

  useEffect(() => {
    if (auth.user) {
      setUser(auth.user);
    } else if (!auth.isChecking) {
      setUser(undefined);
    }
  }, [auth.isChecking, auth.user]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(undefined);
    setAbout(null);
    setCoinBalance(undefined);

    const handleOptionalError = (reason: unknown) => {
      if (controller.signal.aborted) return;
      if (
        reason instanceof AuthError &&
        (reason.status === 401 || reason.status === 403)
      ) {
        setUser(undefined);
        setError(describeError(reason));
      }
    };

    const load = async () => {
      const me = await getCurrentUser(controller.signal);
      if (controller.signal.aborted) return;
      if (!me) {
        setUser(undefined);
        setError(UI.profile.signInRequired);
        return;
      }

      setUser(me);
      setIsLoading(false);

      if (me.has_readme !== false) {
        void getUserAbout(me.username, controller.signal)
          .then((result) => {
            if (!controller.signal.aborted) setAbout(result);
          })
          .catch(handleOptionalError);
      }
      void getCoinBalance(controller.signal)
        .then((balance) => {
          if (!controller.signal.aborted) setCoinBalance(balance);
        })
        .catch(handleOptionalError);
    };

    load()
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (
          reason instanceof AuthError &&
          (reason.status === 401 || reason.status === 403)
        ) {
          setUser(undefined);
        }
        setError(describeError(reason));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  const avatarUrls = useMemo(() => {
    const urls: string[] = [];
    if (user?.avatar_url) urls.push(user.avatar_url);
    if (user?.is_pro) urls.push(PRO_ICON_URL);
    return urls;
  }, [user]);

  useEffect(() => {
    if (avatarUrls.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;
    loadCircularAvatars(avatarUrls, controller.signal, PROFILE_AVATAR_SIZE)
      .then((loaded) => {
        if (cancelled || Object.keys(loaded).length === 0) return;
        setAvatarSources((previous) => ({ ...previous, ...loaded }));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [avatarUrls]);

  const resolvedAvatarSources = useMemo(() => {
    const result: Record<string, string> = {};
    for (const url of avatarUrls) {
      const source =
        avatarSources[url] ?? getCachedAvatar(url, PROFILE_AVATAR_SIZE);
      if (source) result[url] = source;
    }
    return result;
  }, [avatarSources, avatarUrls]);

  const refresh = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const profileUrl = user
    ? `${SITE_URL}/user/${encodeURIComponent(user.username)}/about`
    : SITE_URL;
  const markdown = user
    ? buildProfileMarkdown(
        user,
        user.avatar_url ? resolvedAvatarSources[user.avatar_url] : undefined,
        resolvedAvatarSources[PRO_ICON_URL],
        about,
        coinBalance,
        error,
      )
    : error
      ? UI.profile.loadFailed(error)
      : UI.profile.signInRequired;

  if (!user && isLoading && !error) {
    return (
      <FullscreenLoadingView
        navigationTitle={UI.profile.navigationTitle}
        title={UI.profile.loading}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={user?.username ?? UI.profile.navigationTitle}
      markdown={markdown}
      actions={
        <ActionPanel>
          {error ? (
            <Action
              title={UI.common.retry}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          ) : null}
          {user ? (
            <Action.OpenInBrowser
              title={UI.profile.openProfile}
              url={profileUrl}
              icon={Icon.Person}
            />
          ) : null}
          {user ? (
            <Action.CopyToClipboard
              title={UI.common.copyLink}
              content={profileUrl}
              icon={Icon.Link}
            />
          ) : null}
          {!error ? (
            <Action
              title={UI.common.refresh}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
