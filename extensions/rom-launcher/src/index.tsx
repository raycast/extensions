import {
  List,
  ActionPanel,
  Action,
  LocalStorage,
  Icon,
  getPreferenceValues,
  Image,
  Color,
  Keyboard,
  environment,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { setTimeout as delay } from "node:timers/promises";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import * as path from "path";
import { spawn } from "child_process";
import { launchGame } from "./utils/launcher";
import {
  renderDetailPresentation,
  selectRecentBadges,
} from "./utils/detail-presentation";
import {
  Game,
  Achievement,
  AchievementData,
  PLATFORMS,
  ARCADE_SYSTEMS,
} from "./types";
interface GameMeta {
  release_year?: number;
  genres?: string[];
  developer?: string;
  publisher?: string;
  rating?: number;
}

interface PlayStat {
  lastPlayed: string;
  playCount: number;
}

type ProcessedGame = Game & {
  searchString: string;
  displayName: string;
  statKey: string;
  releaseYear?: string;
  rating?: number;
  meta?: GameMeta;
};

import { getMetadata, Metadata } from "./utils/metadata";
import { getAchievements } from "./utils/achievements";
import ManageLibraries from "./manage-libraries";
import { Detail } from "@raycast/api";
import fs from "fs/promises";

function sanitizeLibretroName(name: string): string {
  return name.replace(/[&*/:`<>?\\|"]/g, "_");
}

function getDisplayName(game: Game, db: Metadata | null): string {
  const baseName = path.parse(game.path).name;

  let title = db?.arcade_names?.[baseName.toLowerCase()] || baseName;

  title = title.replace(/^(.*?),\s*(The|A|An)\b(.*)$/i, "$2 $1$3");

  return title;
}

async function revealRomInExplorer(gamePath: string): Promise<void> {
  try {
    const fileStat = await fs.stat(gamePath);
    if (!fileStat.isFile()) {
      throw new Error("The selected path is not a file.");
    }
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not show ROM in Explorer",
    });
    return;
  }

  const windowsRoot =
    process.env.WINDIR || process.env.SystemRoot || "C:\\Windows";
  const explorerPath = path.join(windowsRoot, "explorer.exe");
  let failureReported = false;

  const reportFailure = (error: unknown) => {
    if (failureReported) return;
    failureReported = true;
    void showFailureToast(error, {
      title: "Could not show ROM in Explorer",
    });
  };

  try {
    const explorer = spawn(explorerPath, [`/select,"${gamePath}"`], {
      detached: true,
      stdio: "ignore",
      shell: false,
      windowsVerbatimArguments: true,
    });
    explorer.once("error", reportFailure);
    explorer.unref();
  } catch (error) {
    reportFailure(error);
  }
}

const SUPPORTED_RA_CORES = new Set([
  "fbneo_libretro",
  "snes9x_libretro",
  "genesis_plus_gx_libretro",
  "pcsx_rearmed_libretro",
  "mupen64plus_next_libretro",
  "mednafen_psx_libretro",
  "mednafen_saturn_libretro",
  "flycast_libretro",
  "ppsspp_libretro",
  "desmume_libretro",
  "melonds_libretro",
  "mgba_libretro",
  "gambatte_libretro",
  "sameboy_libretro",
  "bnes_libretro",
  "mesen_libretro",
  "kega_fusion_libretro",
  "picodrive_libretro",
  "yabause_libretro",
  "duckstation_libretro",
  "swanstation_libretro",
  "opera_libretro",
  "scummvm_libretro",
  "dosbox_pure_libretro",
  "tyrquake_libretro",
  "prboom_libretro",
  "nxengine_libretro",
  "beetle_psx_libretro",
  "beetle_saturn_libretro",
  "beetle_pce_fast_libretro",
  "beetle_supergrafx_libretro",
  "bsnes_libretro",
  "mesen-s_libretro",
  "fceumm_libretro",
  "nestopia_libretro",
  "puae_libretro",
  "vice_x64sc_libretro",
  "hatari_libretro",
  "stella_libretro",
  "prosystem_libretro",
  "handy_libretro",
  "virtualjaguar_libretro",
  "tgbdual_libretro",
  "gpsp_libretro",
  "np2kai_libretro",
  "pokemini_libretro",
  "vecx_libretro",
  "o2em_libretro",
]);

function getSystemIcon(consoleKey: string) {
  const key = consoleKey.toLowerCase();

  const customMap: Record<string, string> = {
    mame: "mame",
    fbneo: "fbneo",
    arcade: "arcade",
    neogeo: "neogeo",
  };

  const fileName = customMap[key] || key;

  return {
    source: `${fileName}.png`,
    fallback: Icon.GameController,
    tintColor: Color.PrimaryText,
  };
}

function baseNormalize(str: string, preserveRoman = false): string {
  let s = str.replace(/^(.*?),\s*(The|A|An)\b(.*)$/i, "$2 $1$3");

  s = s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!preserveRoman) {
    s = s
      .replace(/\bviii\b/g, "8")
      .replace(/\bvii\b/g, "7")
      .replace(/\bvi\b/g, "6")
      .replace(/\biii\b/g, "3")
      .replace(/\bii\b/g, "2")
      .replace(/\biv\b/g, "4")
      .replace(/\bv\b/g, "5");
  }

  return s;
}

function generateCandidates(name: string): string[] {
  const base = baseNormalize(name);

  return [
    name.toLowerCase().trim(),
    base,
    base.replace(/\s/g, "_"),
    base.replace(/\s/g, ""),
    name.toLowerCase().replace(/[^a-z0-9]/g, ""),
  ];
}

function getBoxartUrls(
  systemDef: Metadata["systems"][string],
  game: Game,
  db: Metadata | null,
): string[] {
  const fileName = path.parse(game.path).name;
  const consoleKey = game.console.toUpperCase();

  if (ARCADE_SYSTEMS.includes(consoleKey)) {
    const urls: string[] = [];
    const lookupKey = fileName.toLowerCase();

    const thumbName = db?.arcade_thumbs?.[lookupKey];
    if (thumbName) {
      const sanitizedThumb = sanitizeLibretroName(thumbName);
      const ext = sanitizedThumb.toLowerCase().endsWith(".png") ? "" : ".png";

      urls.push(
        `https://thumbnails.libretro.com/FBNeo%20-%20Arcade%20Games/Named_Boxarts/${encodeURIComponent(sanitizedThumb)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/MAME/Named_Boxarts/${encodeURIComponent(sanitizedThumb)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/FBNeo%20-%20Arcade%20Games/Named_Titles/${encodeURIComponent(sanitizedThumb)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/MAME/Named_Titles/${encodeURIComponent(sanitizedThumb)}${ext}`,
      );
    }

    const fullName = db?.arcade_names?.[lookupKey];
    if (fullName) {
      const sanitizedFull = sanitizeLibretroName(fullName);
      const ext = sanitizedFull.toLowerCase().endsWith(".png") ? "" : ".png";

      urls.push(
        `https://thumbnails.libretro.com/FBNeo%20-%20Arcade%20Games/Named_Titles/${encodeURIComponent(sanitizedFull)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/MAME/Named_Titles/${encodeURIComponent(sanitizedFull)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/FBNeo%20-%20Arcade%20Games/Named_Boxarts/${encodeURIComponent(sanitizedFull)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/MAME/Named_Boxarts/${encodeURIComponent(sanitizedFull)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/FBNeo%20-%20Arcade%20Games/Named_Snaps/${encodeURIComponent(sanitizedFull)}${ext}`,
      );
      urls.push(
        `https://thumbnails.libretro.com/MAME/Named_Snaps/${encodeURIComponent(sanitizedFull)}${ext}`,
      );
    }

    const sanitizedFile = sanitizeLibretroName(fileName);
    const extFile = sanitizedFile.toLowerCase().endsWith(".png") ? "" : ".png";
    urls.push(
      `https://thumbnails.libretro.com/FBNeo%20-%20Arcade%20Games/Named_Titles/${encodeURIComponent(sanitizedFile)}${extFile}`,
    );
    urls.push(
      `https://thumbnails.libretro.com/MAME/Named_Titles/${encodeURIComponent(sanitizedFile)}${extFile}`,
    );

    return urls;
  }

  let libretroName = systemDef?.libretro || systemDef?.name;
  let rawName = fileName;

  if (consoleKey.includes(PLATFORMS.DOS)) {
    libretroName = "DOS";
    const cleanName = fileName
      .toLowerCase()
      .replace(/\s*\(.*?\)\s*/g, "")
      .trim();

    if (db?.dos_thumbs?.[cleanName]) {
      rawName = db.dos_thumbs[cleanName];
    } else if (db?.dos_thumbs) {
      const thumbKeys = Object.keys(db.dos_thumbs);
      const alphaCleanName = cleanName.replace(/[^a-z0-9]/g, "");
      const exactAlphaMatch = thumbKeys.find(
        (k) => k.replace(/[^a-z0-9]/g, "") === alphaCleanName,
      );

      if (exactAlphaMatch) {
        rawName = db.dos_thumbs[exactAlphaMatch];
      } else {
        const normalizedFile = cleanName
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 0 && w !== "the")
          .sort()
          .join(" ");

        const wordMatch = thumbKeys.find((k) => {
          const cleanK = k.replace(/\s*\(.*?\)\s*/g, "").trim();
          const normalizedK = cleanK
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, " ")
            .split(/\s+/)
            .filter((w) => w.length > 0 && w !== "the")
            .sort()
            .join(" ");
          return normalizedK === normalizedFile;
        });

        if (wordMatch) {
          rawName = db.dos_thumbs[wordMatch];
        } else {
          return [];
        }
      }
    } else {
      return [];
    }

    if (!libretroName) return [];
    const sanitizedName = sanitizeLibretroName(rawName);
    return [
      `https://thumbnails.libretro.com/${encodeURIComponent(libretroName)}/Named_Boxarts/${encodeURIComponent(sanitizedName)}.png`,
    ];
  }

  if (!systemDef || !libretroName) return [];
  const lookup = fileName.toLowerCase();
  const customName = db?.arcade_thumbs?.[lookup];

  if (customName) {
    const sanitizedName = sanitizeLibretroName(customName);
    return [
      `https://thumbnails.libretro.com/${encodeURIComponent(libretroName)}/Named_Boxarts/${encodeURIComponent(sanitizedName)}.png`,
    ];
  }

  const urls: string[] = [];
  const baseUrl = `https://thumbnails.libretro.com/${encodeURIComponent(libretroName)}/Named_Boxarts/`;

  const expandedName = fileName
    .replace(/\(U\)/i, "(USA)")
    .replace(/\(E\)/i, "(Europe)")
    .replace(/\(J\)/i, "(Japan)")
    .replace(/\(K\)/i, "(Korea)")
    .replace(/\(W\)/i, "(World)");

  urls.push(
    `${baseUrl}${encodeURIComponent(sanitizeLibretroName(expandedName))}.png`,
  );

  const noSquareBrackets = expandedName.replace(/\s*\[.*?\]\s*/g, "").trim();
  if (noSquareBrackets && noSquareBrackets !== expandedName) {
    urls.push(
      `${baseUrl}${encodeURIComponent(sanitizeLibretroName(noSquareBrackets))}.png`,
    );
  }

  const strippedName = expandedName
    .replace(/\s*\(.*?\)\s*/g, "")
    .replace(/\s*\[.*?\]\s*/g, "")
    .trim();
  if (
    strippedName &&
    strippedName !== noSquareBrackets &&
    strippedName !== expandedName
  ) {
    urls.push(
      `${baseUrl}${encodeURIComponent(sanitizeLibretroName(strippedName))}.png`,
    );
  }

  return urls;
}

function AchievementList({
  achievements,
  gameId,
}: {
  achievements: Achievement[];
  gameId?: number;
}) {
  if (!achievements || achievements.length === 0) {
    return (
      <List navigationTitle="Achievements">
        <List.EmptyView
          icon={Icon.Trophy}
          title="No Achievements Loaded Yet"
          description="If this game supports achievements, they will appear once loaded in the detail panel."
          actions={
            gameId ? (
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open in RetroAchievements"
                  icon={Icon.Link}
                  url={`https://retroachievements.org/game/${gameId}`}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      </List>
    );
  }

  return (
    <List
      navigationTitle="Achievements"
      searchBarPlaceholder="Search achievements..."
    >
      {achievements.map((a) => (
        <List.Item
          key={a.id}
          icon={{ source: a.badgeUrl, mask: Image.Mask.RoundedRectangle }}
          title={a.name}
          subtitle={a.description}
          accessories={[
            ...(a.earnedHardcore ? [{ tag: "Hardcore" }] : []),
            ...(a.points !== undefined ? [{ text: `${a.points} Pts` }] : []),
            { text: a.earned ? "✅" : "🔒" },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="View Achievement Details"
                target={<AchievementDetail achievement={a} gameId={gameId} />}
                icon={a.badgeUrl}
              />
              {gameId && (
                <Action.OpenInBrowser
                  title="Open Game on RetroAchievements"
                  icon={Icon.Globe}
                  url={`https://retroachievements.org/game/${gameId}`}
                  shortcut={
                    process.platform === "darwin"
                      ? { modifiers: ["cmd", "shift"], key: "r" }
                      : { modifiers: ["ctrl", "shift"], key: "r" }
                  }
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function AchievementDetail({
  achievement,
  gameId,
}: {
  achievement: Achievement;
  gameId?: number;
}) {
  const markdown = `
# ${achievement.name}
${achievement.description}

![Badge](${achievement.badgeUrl})
  `;

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Status"
            text={
              achievement.earned
                ? achievement.earnedHardcore
                  ? "Earned (Hardcore)"
                  : "Earned (Softcore)"
                : "Locked"
            }
            icon={
              achievement.earned
                ? achievement.earnedHardcore
                  ? "🏆"
                  : "✅"
                : "🔒"
            }
          />

          {achievement.dateEarned ? (
            <Detail.Metadata.Label
              title="Date Earned"
              text={achievement.dateEarned}
            />
          ) : null}

          <Detail.Metadata.Separator />

          {achievement.points !== undefined && (
            <Detail.Metadata.Label
              title="Points"
              text={`${achievement.points} Pts`}
            />
          )}

          <Detail.Metadata.Label
            title="Total Unlocks"
            text={`👥 ${achievement.numAwarded || 0}`}
          />
          <Detail.Metadata.Label
            title="Hardcore Unlocks"
            text={`👥 ${achievement.numAwardedHardcore || 0}`}
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in RetroAchievements"
            icon={Icon.Link}
            url={`https://retroachievements.org/achievement/${achievement.id}`}
            shortcut={
              process.platform === "darwin"
                ? { modifiers: ["cmd", "shift"], key: "r" }
                : { modifiers: ["ctrl", "shift"], key: "r" }
            }
          />
          {gameId && (
            <Action.OpenInBrowser
              title="Open Game on RetroAchievements"
              icon={Icon.Globe}
              url={`https://retroachievements.org/game/${gameId}`}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
const THUMBNAIL_REPOSITORIES: Record<string, string> = {
  MAME: "MAME",
  "FBNeo - Arcade Games": "FBNeo_-_Arcade_Games",
  "Atari - 2600": "Atari_-_2600",
  "Atari - 5200": "Atari_-_5200",
  "Atari - 7800": "Atari_-_7800",
  "Atari - Lynx": "Atari_-_Lynx",
  "Atari - Jaguar": "Atari_-_Jaguar",
  "Atari - ST": "Atari_-_ST",
  "Nintendo - Nintendo Entertainment System":
    "Nintendo_-_Nintendo_Entertainment_System",
  "Nintendo - Super Nintendo Entertainment System":
    "Nintendo_-_Super_Nintendo_Entertainment_System",
  "Nintendo - Family Computer Disk System":
    "Nintendo_-_Family_Computer_Disk_System",
  "Nintendo - Nintendo 64": "Nintendo_-_Nintendo_64",
  "Nintendo - Game Boy": "Nintendo_-_Game_Boy",
  "Nintendo - Game Boy Color": "Nintendo_-_Game_Boy_Color",
  "Nintendo - Game Boy Advance": "Nintendo_-_Game_Boy_Advance",
  "Nintendo - GameCube": "Nintendo_-_GameCube",
  "Nintendo - Wii": "Nintendo_-_Wii",
  "Nintendo - Nintendo 3DS": "Nintendo_-_Nintendo_3DS",
  "Nintendo - Nintendo DS": "Nintendo_-_Nintendo_DS",
  "Nintendo - Virtual Boy": "Nintendo_-_Virtual_Boy",
  "Nintendo - Pokemon Mini": "Nintendo_-_Pokemon_Mini",
  "Sega - SG-1000": "Sega_-_SG-1000",
  "Sega - Master System - Mark III": "Sega_-_Master_System_-_Mark_III",
  "Sega - Mega Drive - Genesis": "Sega_-_Mega_Drive_-_Genesis",
  "Sega - Game Gear": "Sega_-_Game_Gear",
  "Sega - Mega-CD - Sega CD": "Sega_-_Mega-CD_-_Sega_CD",
  "Sega - 32X": "Sega_-_32X",
  "Sega - Saturn": "Sega_-_Saturn",
  "Sega - Dreamcast": "Sega_-_Dreamcast",
  "Sega - Naomi": "Sega_-_Naomi",
  "Sony - PlayStation": "Sony_-_PlayStation",
  "Sony - PlayStation 2": "Sony_-_PlayStation_2",
  "Sony - PlayStation Portable": "Sony_-_PlayStation_Portable",
  "SNK - Neo Geo": "SNK_-_Neo_Geo",
  "SNK - Neo Geo CD": "SNK_-_Neo_Geo_CD",
  "SNK - Neo Geo Pocket Color": "SNK_-_Neo_Geo_Pocket_Color",
  "Commodore - 64": "Commodore_-_64",
  "Commodore - VIC-20": "Commodore_-_VIC-20",
  "Commodore - Amiga": "Commodore_-_Amiga",
  "NEC - PC Engine - TurboGrafx 16": "NEC_-_PC_Engine_-_TurboGrafx_16",
  "NEC - PC Engine CD - TurboGrafx-CD": "NEC_-_PC_Engine_CD_-_TurboGrafx-CD",
  "NEC - PC Engine SuperGrafx": "NEC_-_PC_Engine_SuperGrafx",
  "NEC - PC-FX": "NEC_-_PC-FX",
  "Sharp - X68000": "Sharp_-_X68000",
  "The 3DO Company - 3DO": "The_3DO_Company_-_3DO",
  "Bandai - WonderSwan Color": "Bandai_-_WonderSwan_Color",
  "Mattel - Intellivision": "Mattel_-_Intellivision",
  "Coleco - ColecoVision": "Coleco_-_ColecoVision",
  "Magnavox - Odyssey2": "Magnavox_-_Odyssey2",
  "Sinclair - ZX Spectrum": "Sinclair_-_ZX_Spectrum",
  "Amstrad - CPC": "Amstrad_-_CPC",
  "Watara - Supervision": "Watara_-_Supervision",
  "GCE - Vectrex": "GCE_-_Vectrex",
  "Emerson - Arcadia 2001": "Emerson_-_Arcadia_2001",
  DOS: "DOS",
  ScummVM: "ScummVM",
  "TIC-80": "TIC-80",
  Dinothawr: "Dinothawr",
  "Cave Story": "Cave_Story",
  MrBoom: "MrBoom",
  Cannonball: "Cannonball",
  Quake: "Quake1",
};

type CoverResult =
  | { state: "resolved"; url: string }
  | { state: "missing" | "unavailable" | "cancelled" };
type CoverState = CoverResult | { state: "loading" };
type CachedCover = { url: string; expiresAt: number; candidates: string };

const imageUrlCache = new Map<string, CachedCover>();
const MAX_CACHE = 200;
const COVER_CACHE_TTL = 5 * 60 * 1000;
const COVER_CACHE_PREFIX = "resolved_img_v2_";

function addToCache(key: string, value: CachedCover) {
  imageUrlCache.delete(key);
  imageUrlCache.set(key, value);
  if (imageUrlCache.size > MAX_CACHE) {
    const oldest = imageUrlCache.keys().next().value;
    if (oldest !== undefined) imageUrlCache.delete(oldest);
  }
}

function githubThumbnailUrl(source: string): string | undefined {
  try {
    const url = new URL(source);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "thumbnails.libretro.com" ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return;
    const parts = url.pathname.split("/");
    if (
      parts.length !== 4 ||
      !/^Named_(Boxarts|Titles|Snaps)$/.test(parts[2]) ||
      !parts[3]
    )
      return;
    const system = decodeURIComponent(parts[1]);
    const repo = Object.hasOwn(THUMBNAIL_REPOSITORIES, system)
      ? THUMBNAIL_REPOSITORIES[system]
      : undefined;
    if (!repo) return;
    const branch = system === "Sega - Naomi" ? "main" : "master";
    return `https://raw.githubusercontent.com/libretro-thumbnails/${repo}/${branch}/${parts[2]}/${parts[3]}`;
  } catch {
    return;
  }
}

type Validation = "valid" | "missing" | "unavailable" | "cancelled";
async function validateCover(
  url: string,
  signal: AbortSignal,
  deadline: number,
): Promise<Validation> {
  if (signal.aborted) return "cancelled";
  const remaining = deadline - Date.now();
  if (remaining <= 0) return "unavailable";
  const timeout = AbortSignal.timeout(Math.max(1, Math.min(3000, remaining)));
  try {
    const response = await fetch(url, {
      method: "HEAD",
      signal: AbortSignal.any([signal, timeout]),
    });
    if (signal.aborted) return "cancelled";
    if (
      response.ok &&
      /^image\//i.test(response.headers.get("content-type")?.trim() ?? "")
    )
      return "valid";
    if (response.status === 404 || response.status === 410) return "missing";
    console.warn(
      `Cover validation inconclusive: HTTP ${response.status}, content-type ${response.headers.get("content-type") ?? "missing"}, ${url}`,
    );
    return "unavailable";
  } catch (error) {
    if (signal.aborted) return "cancelled";
    console.warn(
      `Cover validation ${timeout.aborted ? "timed out" : "network failure"}: ${url}`,
      error,
    );
    return "unavailable";
  }
}

async function findFirstValidUrl(
  urls: string[],
  signal: AbortSignal,
): Promise<CoverResult> {
  const candidates = [...new Set(urls)];
  if (!candidates.length) return { state: "missing" };
  const deadline = Date.now() + 15000;
  let incomplete = false;
  const attempted = new Set<string>();
  for (const primary of candidates) {
    const fallback = githubThumbnailUrl(primary);
    for (const url of fallback ? [primary, fallback] : [primary]) {
      if (attempted.has(url)) continue;
      attempted.add(url);
      if (signal.aborted) return { state: "cancelled" };
      if (Date.now() >= deadline) return { state: "unavailable" };
      const result = await validateCover(url, signal, deadline);
      if (result === "valid") return { state: "resolved", url };
      if (result === "cancelled") return { state: "cancelled" };
      if (result === "unavailable") incomplete = true;
    }
  }
  return { state: incomplete ? "unavailable" : "missing" };
}

function coverPlaceholder(
  state: "missing" | "unavailable",
  appearance: "light" | "dark",
): string {
  const background = appearance === "dark" ? "#252525" : "#eeeeee";
  const text = appearance === "dark" ? "#707070" : "#666666";
  const label = state === "missing" ? "No Cover" : "Cover Unavailable";
  const size = state === "missing" ? 40 : 25;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="250" viewBox="0 0 250 250"><rect width="250" height="250" fill="${background}"/><text x="125" y="125" dominant-baseline="central" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="${size}" fill="${text}">${label}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
const GameDetail = ({
  game,
  db,
  meta,
  playStats,
  cachedAchievements,
  onAchievementsLoaded,
  isSelected,
}: {
  game: Game;
  db: Metadata;
  meta?: GameMeta;
  playStats?: PlayStat;
  cachedAchievements?: AchievementData;
  onAchievementsLoaded?: (gamePath: string, data: AchievementData) => void;
  isSelected?: boolean;
}) => {
  const systemDef = db.systems[game.console];

  const boxartUrls = useMemo(
    () => getBoxartUrls(systemDef, game, db),
    [systemDef, game.path, game.console, db],
  );

  const { retroAchievementsUsername, retroAchievementsApiKey } =
    getPreferenceValues();
  const credentialsMissing =
    !retroAchievementsUsername || !retroAchievementsApiKey;
  const achievementSupported = SUPPORTED_RA_CORES.has(game.core);

  const [achievementData, setAchievementData] =
    useState<AchievementData | null>(cachedAchievements ?? null);
  const cachedAchievementsRef = useRef(cachedAchievements);
  cachedAchievementsRef.current = cachedAchievements;
  const [loadingAchievements, setLoadingAchievements] = useState(false);

  useEffect(() => {
    if (!isSelected) {
      return;
    }
    if (credentialsMissing || !achievementSupported) {
      setAchievementData(null);
      setLoadingAchievements(false);
      return;
    }

    const abortController = new AbortController();
    let isMounted = true;

    setAchievementData(cachedAchievementsRef.current ?? null);
    setLoadingAchievements(true);

    const timer = setTimeout(async () => {
      try {
        const romShortName = path.parse(game.path).name;
        const consoleKey = game.console;

        const platformRaids =
          db.raids?.[consoleKey] ||
          db.raids?.[consoleKey.toLowerCase()] ||
          db.raids?.[consoleKey.toUpperCase()];
        const arcadeRaids = ARCADE_SYSTEMS.includes(consoleKey.toUpperCase())
          ? db.raids?.[PLATFORMS.ARCADE]
          : undefined;
        const systemRaids = platformRaids || arcadeRaids;
        if (!systemRaids) {
          return;
        }

        const resolveGameId = (
          ids: Record<string, number>,
          exactOnly = false,
        ): number | null => {
          const lookupNames: string[] = [romShortName];
          const arcadeName = db.arcade_names?.[romShortName.toLowerCase()];

          if (arcadeName) {
            lookupNames.push(arcadeName);
            const splitMatch = arcadeName.split(/[:/-]/);
            if (splitMatch.length > 1 && splitMatch[0].trim().length > 0) {
              lookupNames.push(splitMatch[0].trim());
            }
          }

          const normalizedRaidsMap: Record<string, number> = {};
          for (const key in ids) {
            const id = ids[key];
            const cleanKey = baseNormalize(key);
            if (!normalizedRaidsMap[cleanKey]) {
              normalizedRaidsMap[cleanKey] = id;
            }
          }

          for (const currentName of lookupNames) {
            const candidates = generateCandidates(currentName);
            const baseRom = baseNormalize(currentName);

            for (const cand of candidates) {
              if (ids[cand]) {
                return ids[cand];
              }
            }

            if (normalizedRaidsMap[baseRom]) {
              return normalizedRaidsMap[baseRom];
            }

            for (const cand of candidates) {
              const normCand = baseNormalize(cand);
              if (normalizedRaidsMap[normCand]) {
                return normalizedRaidsMap[normCand];
              }
            }

            if (exactOnly) {
              continue;
            }

            const removeStopWords = (str: string) =>
              str
                .replace(/\b(the|a|an|of|and|vs|in|on)\b/g, "")
                .replace(/\s+/g, " ")
                .trim();

            const superRom = removeStopWords(baseRom);

            if (superRom.length >= 5) {
              const sequelRegex = /^(2|3|4|5|6|7|8|9|10)\b/;

              for (const cleanDbKey in normalizedRaidsMap) {
                const superDb = removeStopWords(cleanDbKey);

                if (superDb === superRom) {
                  return normalizedRaidsMap[cleanDbKey];
                }

                if (superDb.startsWith(superRom + " ")) {
                  const remainder = superDb.substring(superRom.length).trim();
                  if (!sequelRegex.test(remainder)) {
                    return normalizedRaidsMap[cleanDbKey];
                  }
                }

                if (superRom.startsWith(superDb + " ")) {
                  const remainder = superRom.substring(superDb.length).trim();
                  if (!sequelRegex.test(remainder)) {
                    return normalizedRaidsMap[cleanDbKey];
                  }
                }
              }
            }
          }

          return null;
        };

        const gameId =
          resolveGameId(systemRaids) ??
          (arcadeRaids && arcadeRaids !== systemRaids
            ? resolveGameId(arcadeRaids, true)
            : null);

        if (!gameId) {
          return;
        }

        const data = await getAchievements(
          { retroAchievementsUsername, retroAchievementsApiKey },
          gameId,
          abortController.signal,
        );

        if (!isMounted) {
          return;
        }

        setAchievementData(data ? { ...data, gameId } : null);

        // 🔥 SINGLE SOURCE OF TRUTH SYNC
        if (data && onAchievementsLoaded) {
          onAchievementsLoaded(game.path, { ...data, gameId });
        }
      } catch {
        if (!isMounted) return;
        setAchievementData(null);
      } finally {
        if (isMounted) setLoadingAchievements(false);
      }
    }, 1000);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      abortController.abort();
    };
  }, [
    isSelected,
    game.path,
    game.console,
    db,
    achievementSupported,
    credentialsMissing,
    retroAchievementsUsername,
    retroAchievementsApiKey,
    onAchievementsLoaded,
  ]);

  useEffect(() => {
    if (isSelected && cachedAchievements) {
      setAchievementData(cachedAchievements);
    }
  }, [cachedAchievements, isSelected]);

  const coverKey = `${game.console}_${path.parse(game.path).name}`;
  const candidateSignature = JSON.stringify(boxartUrls);
  const coverDisplayKey = `${coverKey}\u0000${candidateSignature}`;
  const coverAbortable = useRef<AbortController | undefined>(undefined);

  const { data: cover } = usePromise(
    async (
      key: string,
      signature: string,
      urls: string[],
    ): Promise<{ key: string; value: CoverResult }> => {
      const signal = coverAbortable.current?.signal;
      const displayKey = `${key}\u0000${signature}`;

      if (!signal || signal.aborted) {
        return { key: displayKey, value: { state: "cancelled" } };
      }

      try {
        const cached = imageUrlCache.get(key);

        if (
          cached &&
          cached.expiresAt > Date.now() &&
          cached.candidates === signature
        ) {
          return {
            key: displayKey,
            value: { state: "resolved", url: cached.url },
          };
        }

        if (!urls.length) {
          return { key: displayKey, value: { state: "missing" } };
        }

        await delay(1000, undefined, { signal });

        // Stored URLs are hints only: every new session resolves in candidate order again.
        const stored = await LocalStorage.getItem<string>(
          `${COVER_CACHE_PREFIX}${key}`,
        ).catch(() => undefined);

        let previous: CachedCover | undefined;

        try {
          if (stored) previous = JSON.parse(stored) as CachedCover;
        } catch {
          previous = undefined;
        }

        if (signal.aborted) {
          return { key: displayKey, value: { state: "cancelled" } };
        }

        const result = await findFirstValidUrl(urls, signal);

        if (signal.aborted || result.state === "cancelled") {
          return { key: displayKey, value: { state: "cancelled" } };
        }

        if (result.state === "resolved") {
          const expiresAt =
            previous?.url === result.url &&
            previous.candidates === signature &&
            previous.expiresAt > Date.now()
              ? previous.expiresAt
              : Date.now() + COVER_CACHE_TTL;

          const entry = {
            url: result.url,
            expiresAt,
            candidates: signature,
          };

          addToCache(key, entry);

          void LocalStorage.setItem(
            `${COVER_CACHE_PREFIX}${key}`,
            JSON.stringify(entry),
          ).catch((error) => {
            console.warn("Cover URL cache write failed", error);
          });
        }

        return { key: displayKey, value: result };
      } catch (error) {
        if (signal.aborted) {
          return { key: displayKey, value: { state: "cancelled" } };
        }

        console.warn("Cover resolution failed", error);
        return { key: displayKey, value: { state: "unavailable" } };
      }
    },
    [coverKey, candidateSignature, boxartUrls],
    {
      abortable: coverAbortable,
      execute: Boolean(isSelected),
    },
  );

  const coverState: CoverState =
    isSelected &&
    cover?.key === coverDisplayKey &&
    cover.value.state !== "cancelled"
      ? cover.value
      : { state: "loading" };
  const displayUrl =
    coverState.state === "resolved"
      ? coverState.url
      : coverState.state === "missing" || coverState.state === "unavailable"
        ? coverPlaceholder(coverState.state, environment.appearance)
        : "";

  const gameTitle = getDisplayName(game, db);

  const isInitialLoading = coverState.state === "loading";

  const consoleUpper = game.console.toUpperCase();

  let raycastWidth = 110;

  if (
    [
      "ARCADE",
      "FBNEO",
      "CPS1",
      "CPS2",
      "CPS3",
      "NEOGEO",
      "NEOGEO_CD",
      "ATOMISWAVE",
      "NAOMI",
      "DOS",
      "AMIGA",
      "ATARI_ST",
      "SCUMMVM",
      "CANNONBALL",
    ].includes(consoleUpper)
  ) {
    raycastWidth = 110;
  } else if (
    ["GBA", "PSP", "WONDERSWAN", "GAME_GEAR", "LYNX", "SEGA_32X"].includes(
      consoleUpper,
    )
  ) {
    raycastWidth = 120;
  } else if (["N64", "SNES"].includes(consoleUpper)) {
    raycastWidth = 180;
  } else if (["GB", "GBC", "PICO8", "TIC80", "CHIP8"].includes(consoleUpper)) {
    raycastWidth = 120;
  }
  const imgMarkdown = `![Cover](${displayUrl}?raycast-width=${raycastWidth})`;

  const badgeUrls = useMemo(() => {
    if (!achievementSupported || credentialsMissing || !achievementData?.total)
      return [];
    return [
      ...new Set(
        selectRecentBadges(achievementData.achievements).badges.map(
          ({ badgeUrl }) => badgeUrl,
        ),
      ),
    ];
  }, [achievementData, achievementSupported, credentialsMissing]);
  const badgeSignature = JSON.stringify(badgeUrls);
  const badgeAbortable = useRef<AbortController | undefined>(undefined);

  const { data: badges, error: badgeError } = usePromise(
    async (urls: string[]) => {
      const signal = badgeAbortable.current?.signal;
      const signature = JSON.stringify(urls);

      if (!signal || signal.aborted || !urls.length) {
        return {
          signature,
          images: new Map<string, string>(),
        };
      }

      return {
        signature,
        images: await loadBadgeImages(urls, signal),
      };
    },
    [badgeUrls],
    {
      abortable: badgeAbortable,
      execute: Boolean(isSelected),
      onError: (error) => {
        console.warn("Achievement badge loading failed", error);
      },
    },
  );

  const markdownContent = renderDetailPresentation({
    appearance: environment.appearance,
    title: gameTitle,
    coverMarkdown: isInitialLoading
      ? "_Loading cover image..._"
      : `<div align="center">\n\n${imgMarkdown}\n\n</div>`,
    achievementSupported,
    achievementLoading: loadingAchievements,
    credentialsMissing,
    achievements: achievementData,
    badgeImages:
      badges?.signature === badgeSignature ? badges.images : undefined,
    badgeImagesLoading:
      Boolean(isSelected) &&
      badgeUrls.length > 0 &&
      badges?.signature !== badgeSignature &&
      !badgeError,
    playStats,
    meta,
    system: systemDef?.name || game.console,
    core: game.core,
    format: path.extname(game.path).toUpperCase().replace(".", ""),
    location: path.basename(path.dirname(game.path)),
    fullPath: game.path,
  });

  return <List.Item.Detail markdown={markdownContent} />;
};

// The Markdown fallback can use the original URL if its PNG cannot be inlined.
async function readBadgeImage(
  source: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  const limit = 32 * 1024;
  try {
    const url = new URL(source);
    if (
      url.origin !== "https://media.retroachievements.org" ||
      url.username ||
      url.password ||
      !/^\/Badge\/[a-z0-9_-]+\.png$/i.test(url.pathname)
    )
      return;
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
      redirect: "error",
    });
    if (
      !response.ok ||
      response.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "image/png" ||
      Number(response.headers.get("content-length")) > limit
    ) {
      await response.body?.cancel();
      return;
    }
    const reader = response.body?.getReader();
    if (!reader) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit || signal.aborted) {
        await reader.cancel();
        return;
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
    if (bytes.subarray(0, 8).equals(pngSignature))
      return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    // A badge failure must leave the rest of the achievements visible.
  }
}

async function loadBadgeImages(
  urls: string[],
  signal: AbortSignal,
): Promise<ReadonlyMap<string, string>> {
  const images = new Map<string, string>();
  let next = 0;
  const worker = async () => {
    while (!signal.aborted && next < urls.length) {
      const url = urls[next++];
      const image = await readBadgeImage(url, signal);
      if (image && !signal.aborted) images.set(url, image);
    }
  };
  await Promise.all([worker(), worker()]);
  return images;
}

export default function Command() {
  const [games, setGames] = useState<ProcessedGame[]>([]);
  const [metadata, setMetadata] = useState<Metadata | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [systemFilter, setSystemFilter] = useState<string>("ALL");
  const [sortOrder, setSortOrder] = useState<string>("AZ");
  const [initialDropdown, setInitialDropdown] = useState<string | null>(null);
  const [globalStats, setGlobalStats] = useState<Record<string, PlayStat>>({});
  const [achievementCache, setAchievementCache] = useState<
    Record<string, AchievementData>
  >({});
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState(searchText);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText), 250);
    return () => clearTimeout(t);
  }, [searchText]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectionTimer = useRef<NodeJS.Timeout | null>(null);
  const isDataLoadingRef = useRef(false);

  const { showDetails } = getPreferenceValues<{ showDetails: boolean }>();

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    if (isDataLoadingRef.current) return;
    isDataLoadingRef.current = true;
    setIsLoading(true);
    try {
      const { data: db } = await getMetadata();
      setMetadata(db);

      const cachePath = path.join(environment.supportPath, "gamesCache.json");
      let scannedGames: Game[] = [];
      try {
        const gamesCacheRaw = await fs.readFile(cachePath, "utf8");
        scannedGames = JSON.parse(gamesCacheRaw);
      } catch (e) {
        console.error("Games cache file read error:", e);
      }

      let tempMeta: Record<string, GameMeta> = {};
      try {
        const metaPath = path.join(
          environment.assetsPath,
          "game_metadata.json",
        );
        const metaRaw = await fs.readFile(metaPath, "utf8");
        tempMeta = JSON.parse(metaRaw) as Record<string, GameMeta>;
      } catch (error) {
        console.error("Metadata JSON parse error:", error);
      }

      const processedGames: ProcessedGame[] = scannedGames
        .map((game) => {
          const fileName = path.parse(game.path).name;
          const displayName = getDisplayName(game, db);
          const searchParts = [
            displayName.toLowerCase(),
            fileName.toLowerCase(),
          ];

          const keyFromFile = baseNormalize(fileName);
          const keyFromDisplay = baseNormalize(displayName);
          const gameMeta =
            tempMeta[keyFromFile] || tempMeta[keyFromDisplay] || null;

          if (gameMeta) {
            if (gameMeta.release_year)
              searchParts.push(String(gameMeta.release_year));
            if (gameMeta.genres)
              searchParts.push(
                ...gameMeta.genres.map((g: string) => g.toLowerCase()),
              );
            if (gameMeta.developer)
              searchParts.push(gameMeta.developer.toLowerCase());
            if (gameMeta.publisher)
              searchParts.push(gameMeta.publisher.toLowerCase());
          }

          const parentFolder = path.basename(path.dirname(game.path));
          const statKey = `${parentFolder}_${game.console}_${fileName}`;

          return {
            ...game,
            searchString: searchParts.join(" ").toLowerCase(),
            displayName,
            statKey,
            meta: gameMeta,
          };
        })
        .sort((a, b) => a.displayName.localeCompare(b.displayName));

      tempMeta = {};

      const statsRaw = await LocalStorage.getItem<string>("playStats");
      if (statsRaw) {
        try {
          const stats = JSON.parse(statsRaw);
          let needsSave = false;

          for (const game of scannedGames) {
            if (stats[game.path]) {
              const parentFolder = path.basename(path.dirname(game.path));
              const rawFileName = path.parse(game.path).name;
              const newKey = `${parentFolder}_${game.console}_${rawFileName}`;

              stats[newKey] = stats[game.path];
              delete stats[game.path];
              needsSave = true;
            }
          }

          if (needsSave) {
            await LocalStorage.setItem("playStats", JSON.stringify(stats));
          }
          setGlobalStats(stats);
        } catch (e) {
          console.error("Stats migration parse error", e);
        }
      }

      const savedSort = await LocalStorage.getItem<string>("sortOrder");
      if (savedSort) {
        setSortOrder(savedSort);
        setInitialDropdown(savedSort);
      } else {
        setInitialDropdown("AZ");
      }
      setGames(processedGames);
    } finally {
      setIsLoading(false);
      isDataLoadingRef.current = false;
    }
  }

  const uniqueSystems = useMemo(() => {
    return Array.from(new Set(games.map((g) => g.console))).sort((a, b) => {
      const nameA = metadata?.systems[a]?.name || a;
      const nameB = metadata?.systems[b]?.name || b;
      return nameA.localeCompare(nameB);
    });
  }, [games, metadata]);

  const MAX_ACHIEVEMENT_CACHE = 50;

  const handleAchievementsLoaded = useCallback(
    (gamePath: string, data: AchievementData) => {
      setAchievementCache((prev) => {
        if (prev[gamePath]?.achievements === data.achievements) return prev;
        const updated = { ...prev, [gamePath]: data };
        const keys = Object.keys(updated);
        if (keys.length > MAX_ACHIEVEMENT_CACHE) {
          const toRemove = keys.slice(0, keys.length - MAX_ACHIEVEMENT_CACHE);
          toRemove.forEach((k) => delete updated[k]);
        }
        return updated;
      });
    },
    [],
  );

  const finalGamesList = useMemo(() => {
    const systemFiltered =
      systemFilter === "ALL"
        ? games
        : games.filter((g) => g.console === systemFilter);

    const trimmed = debouncedSearch.trim().toLowerCase();

    if (!trimmed) {
      return [...systemFiltered].sort((a, b) => {
        if (sortOrder === "LAST_PLAYED") {
          const dateA = globalStats[a.statKey]?.lastPlayed
            ? new Date(globalStats[a.statKey].lastPlayed).getTime()
            : 0;
          const dateB = globalStats[b.statKey]?.lastPlayed
            ? new Date(globalStats[b.statKey].lastPlayed).getTime()
            : 0;
          return dateB - dateA;
        }
        if (sortOrder === "MOST_PLAYED") {
          const countA = globalStats[a.statKey]?.playCount || 0;
          const countB = globalStats[b.statKey]?.playCount || 0;
          return countB - countA;
        }
        return a.displayName.localeCompare(b.displayName);
      });
    }

    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const results: { game: ProcessedGame; score: number }[] = [];

    for (let i = 0; i < systemFiltered.length; i++) {
      const g = systemFiltered[i];

      let matched = true;
      for (const t of tokens) {
        if (!g.searchString.includes(t)) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      let score = 0;
      const name = g.displayName.toLowerCase();
      const raw = path.parse(g.path).name.toLowerCase();

      for (const t of tokens) {
        if (name === t || raw === t) score += 100;
        else if (name.includes(t)) score += 45;
        else if (raw.includes(t)) score += 40;
        else score += 15;
      }

      score -= Math.max(0, tokens.length - 1) * 3;
      results.push({ game: g, score });
    }

    results.sort((a, b) => b.score - a.score);
    return results.map((r) => r.game);
  }, [games, systemFilter, debouncedSearch, sortOrder, globalStats]);

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      searchBarPlaceholder="Filter games by name..."
      isShowingDetail={showDetails && finalGamesList.length > 0}
      onSelectionChange={(id) => {
        if (selectionTimer.current) clearTimeout(selectionTimer.current);
        selectionTimer.current = setTimeout(() => {
          setSelectedId(id ?? null);
        }, 200);
      }}
      searchBarAccessory={
        initialDropdown ? (
          <List.Dropdown
            tooltip="Sort & Filter"
            defaultValue={initialDropdown}
            onChange={async (val) => {
              if (["AZ", "LAST_PLAYED", "MOST_PLAYED"].includes(val)) {
                setSortOrder(val);
                await LocalStorage.setItem("sortOrder", val);
              } else {
                setSystemFilter(val);
              }
            }}
          >
            <List.Dropdown.Section title="Sort Options">
              <List.Dropdown.Item title="A-Z" value="AZ" icon={Icon.Text} />
              <List.Dropdown.Item
                title="Last Played"
                value="LAST_PLAYED"
                icon={Icon.Clock}
              />
              <List.Dropdown.Item
                title="Most Played"
                value="MOST_PLAYED"
                icon={Icon.Star}
              />
            </List.Dropdown.Section>

            <List.Dropdown.Section title="Filter by System">
              <List.Dropdown.Item
                title={systemFilter === "ALL" ? "✓ All Systems" : "All Systems"}
                value="ALL"
                icon={Icon.List}
              />
              {uniqueSystems.map((sys) => {
                const sysName = metadata?.systems[sys]?.name || sys;
                return (
                  <List.Dropdown.Item
                    key={sys}
                    title={systemFilter === sys ? `✓ ${sysName}` : sysName}
                    value={sys}
                    icon={getSystemIcon(sys)}
                  />
                );
              })}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : null
      }
    >
      <List.EmptyView
        icon={Icon.GameController}
        title="No ROMs Found"
        description="Press Enter to manage your libraries and add ROM folders."
        actions={
          <ActionPanel>
            <Action.Push
              title="Manage Libraries"
              target={<ManageLibraries onRefresh={loadData} />}
              icon={Icon.Gear}
            />
          </ActionPanel>
        }
      />

      {finalGamesList.map((game) => {
        const isSelected = metadata && selectedId && game.path === selectedId;

        return (
          <List.Item
            id={game.path}
            key={game.path}
            title={game.displayName}
            icon={getSystemIcon(game.console)}
            accessories={
              !showDetails
                ? [
                    {
                      text:
                        metadata?.systems[game.console]?.name || game.console,
                    },
                  ]
                : []
            }
            detail={
              showDetails && metadata && isSelected ? (
                <GameDetail
                  key={game.path}
                  game={game}
                  db={metadata}
                  meta={game.meta}
                  playStats={globalStats[game.statKey]}
                  cachedAchievements={achievementCache[game.path]}
                  onAchievementsLoaded={handleAchievementsLoaded}
                  isSelected={true}
                />
              ) : null
            }
            actions={
              <ActionPanel>
                <Action
                  title="Play Now"
                  icon={Icon.PlayFilled}
                  onAction={() => launchGame(game)}
                />
                {/* eslint-disable @raycast/prefer-common-shortcut -- Revealing a file is not an edit action. */}
                {process.platform === "win32" ? (
                  <Action
                    title="Show in Explorer"
                    icon={Icon.HardDrive}
                    shortcut={{
                      macOS: { modifiers: ["cmd"], key: "e" },
                      Windows: { modifiers: ["ctrl"], key: "e" },
                    }}
                    onAction={() => {
                      void revealRomInExplorer(game.path);
                    }}
                  />
                ) : (
                  <Action.ShowInFinder
                    title="Show in Explorer"
                    path={game.path}
                    shortcut={{
                      macOS: { modifiers: ["cmd"], key: "e" },
                      Windows: { modifiers: ["ctrl"], key: "e" },
                    }}
                  />
                )}
                {/* eslint-enable @raycast/prefer-common-shortcut */}
                {SUPPORTED_RA_CORES.has(game.core) &&
                  achievementCache[game.path]?.total > 0 && (
                    <Action.Push
                      title="View All Achievements"
                      icon={Icon.Trophy}
                      target={
                        <AchievementList
                          achievements={
                            achievementCache[game.path]?.achievements || []
                          }
                          gameId={achievementCache[game.path]?.gameId}
                        />
                      }
                      shortcut={
                        process.platform === "darwin"
                          ? { modifiers: ["cmd", "shift"], key: "a" }
                          : { modifiers: ["ctrl", "shift"], key: "a" }
                      }
                    />
                  )}
                <Action.Push
                  title="Manage Libraries"
                  target={<ManageLibraries onRefresh={loadData} />}
                  icon={Icon.Gear}
                  shortcut={
                    process.platform === "darwin"
                      ? { modifiers: ["cmd"], key: "m" }
                      : { modifiers: ["ctrl"], key: "m" }
                  }
                />
                <Action.CopyToClipboard
                  title="Copy Full Path"
                  content={game.path}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
