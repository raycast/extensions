import { environment } from "@raycast/api";
import { CURATED_TV_APPS } from "../core/app-catalog";
import { RemoteActionName } from "../protocols/remote-v2/keycodes";

export interface TouchpadHudProps {
  keyLayout: "wasd" | "hjkl";
  connected: boolean;
  poweredOn: boolean;
  isPlaying?: boolean;
  lastAction?: RemoteActionName | null;
  lastActionLabel?: string | null;
  volumePercent?: number;
  volumeMuted?: boolean;
  imeActive?: boolean;
  imeFieldLabel?: string | null;
  typingMode?: boolean;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Renders a pure, non-scrollable (`328x324`), transparent-canvas (`fill="none"`)
 * Interactive Remote Control Map (D-Pad + Back/Home/Play + Volume/Mute Rocker)
 * with live keypress illumination and zero metadata clutter underneath.
 */
export function renderTouchpadHudMarkdown(props: TouchpadHudProps): string {
  const isLight = environment.appearance === "light";

  const keys =
    props.keyLayout === "hjkl"
      ? { up: "K", down: "J", left: "H", right: "L", home: "G" }
      : { up: "W", down: "S", left: "A", right: "D", home: "H" };

  const baseInk = isLight ? "#0F172A" : "#FFFFFF";
  const textPrimary = isLight ? "#0F172A" : "#F8FAFC";
  const textMuted = isLight ? "#64748B" : "#94A3B8";
  const surfaceOpacity = isLight ? "0.055" : "0.07";
  const strokeOpacity = isLight ? "0.14" : "0.18";
  const centerOpacity = isLight ? "0.9" : "0.13";

  const accent = "#3B82F6";
  const green = "#22C55E";
  const red = "#EF4444";

  const isUp = props.lastAction === "up";
  const isDown = props.lastAction === "down";
  const isLeft = props.lastAction === "left";
  const isRight = props.lastAction === "right";
  const isSelect = props.lastAction === "select" || props.lastAction === "long_select";
  const isBack = props.lastAction === "back";
  const isHome = props.lastAction === "home";
  const isPlay = props.lastAction === "play_pause";
  const isVolDown = props.lastAction === "volume_down";
  const isVolUp = props.lastAction === "volume_up";
  const isMutePress = props.lastAction === "mute";

  const volPct = props.volumeMuted ? 0 : Math.max(0, Math.min(100, props.volumePercent ?? 45));
  const volBarFill = Math.round((volPct / 100) * 116);

  const imeHighlighted = Boolean(props.typingMode || props.imeActive);
  const statusDotColor = !props.connected
    ? "#F59E0B"
    : imeHighlighted
      ? "#8B5CF6"
      : props.poweredOn
        ? green
        : "#94A3B8";
  const topLabel = props.lastActionLabel
    ? props.lastActionLabel
    : !props.connected
      ? "Connecting…"
      : props.typingMode
        ? props.imeFieldLabel
          ? `Typing: ${props.imeFieldLabel.slice(0, 14)}`
          : "Typing Mode"
        : props.imeActive
          ? "TV Keyboard Open"
          : props.poweredOn
            ? "Remote Ready"
            : "Standby";

  const pillFill = (active: boolean, activeColor = accent) => (active ? activeColor : baseInk);
  const pillFillOp = (active: boolean) => (active ? "0.92" : surfaceOpacity);
  const pillStroke = (active: boolean, activeColor = accent) => (active ? activeColor : baseInk);
  const pillStrokeOp = (active: boolean) => (active ? "1" : strokeOpacity);
  const pillText = (active: boolean) => (active ? "#FFFFFF" : textPrimary);
  const pillSubText = (active: boolean) => (active ? "#DBEAFE" : textMuted);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="334" viewBox="0 0 340 334" fill="none">
  <defs>
    <radialGradient id="dpadGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="${props.lastAction ? "0.28" : "0.08"}"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="dpadRim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${baseInk}" stop-opacity="${isLight ? "0.22" : "0.28"}"/>
      <stop offset="100%" stop-color="${baseInk}" stop-opacity="0.07"/>
    </linearGradient>
    <linearGradient id="volFill" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38BDF8"/>
      <stop offset="100%" stop-color="${accent}"/>
    </linearGradient>
  </defs>

  <!-- Minimal Top Status Indicator -->
  <rect x="92" y="4" width="156" height="22" rx="11" fill="${imeHighlighted ? "#8B5CF6" : baseInk}" fill-opacity="${imeHighlighted ? "0.14" : surfaceOpacity}" stroke="${imeHighlighted ? "#8B5CF6" : baseInk}" stroke-opacity="${imeHighlighted ? "0.45" : "0.08"}" stroke-width="1"/>
  <circle cx="106" cy="15" r="3.5" fill="${props.lastAction ? accent : statusDotColor}"/>
  <text x="174" y="19" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="10.5" font-weight="600" fill="${props.lastAction ? accent : imeHighlighted ? "#8B5CF6" : textMuted}">${esc(topLabel)}</text>

  <!-- Sculpted Circular D-Pad (Center y=114, r=76) -->
  <circle cx="170" cy="114" r="88" fill="url(#dpadGlow)"/>
  <circle cx="170" cy="114" r="76" fill="${baseInk}" fill-opacity="${surfaceOpacity}" stroke="url(#dpadRim)" stroke-width="1.75"/>
  <circle cx="170" cy="114" r="70" stroke="${baseInk}" stroke-opacity="0.04" stroke-width="1"/>

  <!-- Subtle Quadrant Dividers -->
  <line x1="128" y1="72" x2="146" y2="90" stroke="${baseInk}" stroke-opacity="0.08" stroke-width="1"/>
  <line x1="212" y1="72" x2="194" y2="90" stroke="${baseInk}" stroke-opacity="0.08" stroke-width="1"/>
  <line x1="128" y1="156" x2="146" y2="138" stroke="${baseInk}" stroke-opacity="0.08" stroke-width="1"/>
  <line x1="212" y1="156" x2="194" y2="138" stroke="${baseInk}" stroke-opacity="0.08" stroke-width="1"/>

  <!-- Active Directional Arcs -->
  ${isUp ? `<path d="M 122 55 A 76 76 0 0 1 218 55" stroke="${accent}" stroke-width="4.5" stroke-linecap="round"/>` : ""}
  ${isDown ? `<path d="M 122 173 A 76 76 0 0 0 218 173" stroke="${accent}" stroke-width="4.5" stroke-linecap="round"/>` : ""}
  ${isLeft ? `<path d="M 111 66 A 76 76 0 0 0 111 162" stroke="${accent}" stroke-width="4.5" stroke-linecap="round"/>` : ""}
  ${isRight ? `<path d="M 229 66 A 76 76 0 0 1 229 162" stroke="${accent}" stroke-width="4.5" stroke-linecap="round"/>` : ""}

  <!-- Up Key -->
  <path d="M 166 50 L 170 45 L 174 50" stroke="${isUp ? accent : textMuted}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="170" y="65" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="12" font-weight="700" fill="${isUp ? accent : textPrimary}">${keys.up}</text>

  <!-- Down Key -->
  <text x="170" y="171" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="12" font-weight="700" fill="${isDown ? accent : textPrimary}">${keys.down}</text>
  <path d="M 166 178 L 170 183 L 174 178" stroke="${isDown ? accent : textMuted}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- Left Key -->
  <path d="M 106 110 L 101 114 L 106 118" stroke="${isLeft ? accent : textMuted}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="118" y="118" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="12" font-weight="700" fill="${isLeft ? accent : textPrimary}">${keys.left}</text>

  <!-- Right Key -->
  <text x="222" y="118" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="12" font-weight="700" fill="${isRight ? accent : textPrimary}">${keys.right}</text>
  <path d="M 234 110 L 239 114 L 234 118" stroke="${isRight ? accent : textMuted}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- Center OK Button -->
  <circle cx="170" cy="114" r="30" fill="${isSelect ? accent : baseInk}" fill-opacity="${isSelect ? "0.95" : centerOpacity}" stroke="${isSelect ? accent : baseInk}" stroke-opacity="${isSelect ? "1" : strokeOpacity}" stroke-width="1.5"/>
  <text x="170" y="113" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="12" font-weight="800" fill="${isSelect ? "#FFFFFF" : textPrimary}">OK</text>
  <text x="170" y="125" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9" font-weight="600" fill="${isSelect ? "#DBEAFE" : textMuted}">E  •  ↵</text>

  <!-- Row 2: Back | Home | Play/Pause Tactile Remote Buttons (y=204..246) -->
  <g transform="translate(32, 204)">
    <!-- Back (Q) -->
    <rect x="0" y="0" width="84" height="40" rx="13" fill="${pillFill(isBack)}" fill-opacity="${pillFillOp(isBack)}" stroke="${pillStroke(isBack)}" stroke-opacity="${pillStrokeOp(isBack)}" stroke-width="1.2"/>
    <text x="42" y="19" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11.5" font-weight="700" fill="${pillText(isBack)}">↩ Back</text>
    <text x="42" y="32" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" fill="${pillSubText(isBack)}">Q / B</text>

    <!-- Home (H in WASD / G in HJKL) -->
    <rect x="94" y="0" width="84" height="40" rx="13" fill="${pillFill(isHome)}" fill-opacity="${pillFillOp(isHome)}" stroke="${pillStroke(isHome)}" stroke-opacity="${pillStrokeOp(isHome)}" stroke-width="1.2"/>
    <text x="136" y="19" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11.5" font-weight="700" fill="${pillText(isHome)}">⌂ Home</text>
    <text x="136" y="32" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" fill="${pillSubText(isHome)}">${keys.home}</text>

    <!-- Play/Pause (Space) -->
    <rect x="188" y="0" width="88" height="40" rx="13" fill="${pillFill(isPlay)}" fill-opacity="${pillFillOp(isPlay)}" stroke="${pillStroke(isPlay)}" stroke-opacity="${pillStrokeOp(isPlay)}" stroke-width="1.2"/>
    <text x="232" y="19" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11.5" font-weight="700" fill="${pillText(isPlay)}">${props.isPlaying ? "⏸ Pause" : "⏯ Play"}</text>
    <text x="232" y="32" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" fill="${pillSubText(isPlay)}">Space</text>
  </g>

  <!-- Row 3: Dedicated Volume Rocker + Mute Bar (y=256..298) -->
  <g transform="translate(32, 256)">
    <rect x="0" y="0" width="218" height="42" rx="14" fill="${baseInk}" fill-opacity="${surfaceOpacity}" stroke="${baseInk}" stroke-opacity="${strokeOpacity}" stroke-width="1.2"/>

    <!-- Vol - Cap -->
    <rect x="5" y="5" width="32" height="32" rx="10" fill="${pillFill(isVolDown)}" fill-opacity="${isVolDown ? "0.92" : "0.08"}"/>
    <text x="21" y="25" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="14" font-weight="800" fill="${pillText(isVolDown)}">−</text>

    <!-- Volume Slider Track & Level -->
    <rect x="46" y="18" width="116" height="6" rx="3" fill="${baseInk}" fill-opacity="0.13"/>
    <rect x="46" y="18" width="${volBarFill}" height="6" rx="3" fill="${props.volumeMuted ? red : "url(#volFill)"}"/>
    <text x="104" y="13" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9" font-weight="700" fill="${props.volumeMuted ? red : textMuted}">${props.volumeMuted ? "MUTED" : props.volumePercent !== undefined ? `VOL ${props.volumePercent}%` : "VOLUME"}</text>

    <!-- Vol + (=) Cap -->
    <rect x="181" y="5" width="32" height="32" rx="10" fill="${pillFill(isVolUp)}" fill-opacity="${isVolUp ? "0.92" : "0.08"}"/>
    <text x="197" y="25" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="13" font-weight="800" fill="${pillText(isVolUp)}">+</text>

    <!-- Mute (M) Pill -->
    <rect x="226" y="0" width="50" height="42" rx="14" fill="${pillFill(Boolean(props.volumeMuted || isMutePress), red)}" fill-opacity="${props.volumeMuted || isMutePress ? "0.9" : surfaceOpacity}" stroke="${pillStroke(Boolean(props.volumeMuted || isMutePress), red)}" stroke-opacity="${pillStrokeOp(Boolean(props.volumeMuted || isMutePress))}" stroke-width="1.2"/>
    <text x="251" y="19" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11" font-weight="700" fill="${pillText(Boolean(props.volumeMuted || isMutePress))}">Mute</text>
    <text x="251" y="32" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" fill="${props.volumeMuted || isMutePress ? "#FEE2E2" : textMuted}">M</text>
  </g>

  <!-- Subtle Micro Legend -->
  <text x="170" y="320" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="500" fill="${textMuted}" fill-opacity="0.8">/ Type  •  ⌘M Media  •  R Apps  •  O Settings  •  P Power</text>
</svg>`;

  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}?raycast-width=326&raycast-height=320`;
  return `![Remote Map](${uri})`;
}

export interface MediaDeckHudProps {
  tvName?: string;
  connected: boolean;
  poweredOn: boolean;
  appName?: string;
  mediaTitle?: string;
  mediaSubtitle?: string;
  playerState?: "IDLE" | "PLAYING" | "PAUSED" | "BUFFERING";
  currentTimeSeconds?: number;
  durationSeconds?: number;
  volumePercent?: number;
  volumeMuted?: boolean;
  volumeLevel?: number;
  volumeMax?: number;
  lastAction?: RemoteActionName | null;
  lastActionLabel?: string | null;
}

function formatDeckTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function resolveAppTint(appName?: string): { primary: string; secondary: string; glyph: "play" | "music" | "tv" } {
  const lower = appName?.trim().toLowerCase() ?? "";
  if (lower) {
    const matched = CURATED_TV_APPS.find((app) => {
      const candidate = app.name.toLowerCase();
      return lower === candidate || lower.includes(candidate) || candidate.includes(lower);
    });
    if (matched) {
      return {
        primary: matched.bannerColors[0],
        secondary: matched.bannerColors[1],
        glyph: matched.category === "Music & Audio" || lower.includes("music") ? "music" : "play",
      };
    }
    if (lower.includes("music") || lower.includes("spotify") || lower.includes("tidal")) {
      return { primary: "#FA2D48", secondary: "#FB5C74", glyph: "music" };
    }
  }
  return { primary: "#0A84FF", secondary: "#5E5CE6", glyph: "tv" };
}

export function renderMediaDeckHudMarkdown(props: MediaDeckHudProps): string {
  const dark = environment.appearance === "dark";
  const baseInk = dark ? "#FFFFFF" : "#0F172A";
  const textPrimary = dark ? "#FFFFFF" : "#1C1C1E";
  const textMuted = dark ? "#AEAEB2" : "#6C6C70";
  const appleBlue = "#0A84FF";
  const appleGreen = "#30D158";
  const appleAmber = "#FF9F0A";
  const appleRed = "#FF453A";

  const active = (name: RemoteActionName) => props.lastAction === name;
  const appTint = resolveAppTint(props.appName);

  const isPlaying = props.playerState === "PLAYING";
  const isPaused = props.playerState === "PAUSED";
  const isBuffering = props.playerState === "BUFFERING";

  const statusDotColor = !props.connected
    ? appleAmber
    : !props.poweredOn
      ? "#8E8E93"
      : isPlaying
        ? appleGreen
        : isPaused || isBuffering
          ? appleAmber
          : appleBlue;

  const eyebrow =
    props.appName && props.tvName
      ? `${props.appName} • ${props.tvName}`
      : props.appName || props.tvName || "Android TV";
  const titleLine = props.mediaTitle
    ? truncateText(props.mediaTitle, 22)
    : props.appName
      ? truncateText(props.appName, 22)
      : "Not Playing";
  const subLine = props.mediaSubtitle
    ? truncateText(props.mediaSubtitle, 28)
    : !props.connected
      ? "Connecting to TV…"
      : !props.poweredOn
        ? "TV in Standby"
        : isPlaying
          ? "Playing on TV"
          : isPaused
            ? "Paused on TV"
            : props.tvName
              ? `Ready on ${truncateText(props.tvName, 18)}`
              : "Control Center Deck";

  const hasDuration = typeof props.durationSeconds === "number" && props.durationSeconds > 0;
  const currentSec = typeof props.currentTimeSeconds === "number" ? Math.max(0, props.currentTimeSeconds) : 0;
  const progressRatio = hasDuration ? Math.max(0, Math.min(1, currentSec / props.durationSeconds!)) : 0;
  const progressWidth = hasDuration ? Math.max(5, Math.round(288 * progressRatio)) : isPlaying ? 96 : 0;

  const leftTime =
    hasDuration || (typeof props.currentTimeSeconds === "number" && currentSec > 0)
      ? formatDeckTime(currentSec)
      : "0:00";
  const rightTime = hasDuration
    ? `-${formatDeckTime(Math.max(0, props.durationSeconds! - currentSec))}`
    : isPlaying
      ? "LIVE"
      : isPaused
        ? "PAUSED"
        : "App Controlled";

  const volPct = typeof props.volumePercent === "number" ? Math.max(0, Math.min(100, props.volumePercent)) : undefined;
  const volFillWidth =
    props.volumeMuted || volPct === undefined || volPct === 0 ? 0 : Math.max(7, Math.round(214 * (volPct / 100)));
  const volReadout = props.volumeMuted
    ? "Muted"
    : props.volumeMax && props.volumeMax > 0 && props.volumeLevel !== undefined
      ? props.volumeMax === 100
        ? `${props.volumeLevel}%`
        : `${props.volumeLevel}/${props.volumeMax} · ${volPct ?? Math.round((props.volumeLevel / props.volumeMax) * 100)}%`
      : volPct !== undefined
        ? `${volPct}%`
        : "—";

  const isSeeking = active("rewind") || active("fast_forward");
  const isVolActive = active("volume_up") || active("volume_down");
  const routeColor = props.connected && props.poweredOn ? appleBlue : textMuted;

  // Artwork center glyph (x=26..74, y=28..76 => center 50, 52)
  const artworkGlyph = isPlaying
    ? `<rect x="40" y="49" width="4" height="12" rx="2" fill="#FFFFFF" fill-opacity="0.95"/>
       <rect x="48" y="42" width="4" height="19" rx="2" fill="#FFFFFF"/>
       <rect x="56" y="46" width="4" height="15" rx="2" fill="#FFFFFF" fill-opacity="0.95"/>`
    : appTint.glyph === "music"
      ? `<path d="M46 58 V44.5 L57 42 V55.5" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
         <circle cx="43.5" cy="58.5" r="3" fill="#FFFFFF"/>
         <circle cx="54.5" cy="56" r="3" fill="#FFFFFF"/>`
      : appTint.glyph === "play"
        ? `<path d="M45 43.5 L58.5 52 L45 60.5 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="2.4" stroke-linejoin="round"/>`
        : `<rect x="39" y="43.5" width="22" height="14" rx="3" fill="none" stroke="#FFFFFF" stroke-width="2"/>
           <line x1="45" y1="61" x2="55" y2="61" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>`;

  const capsuleFill = (isActive: boolean, tint: string) => (isActive ? tint : baseInk);
  const capsuleFillOp = (isActive: boolean) => (isActive ? (dark ? "0.24" : "0.14") : dark ? "0.085" : "0.055");
  const capsuleStroke = (isActive: boolean, tint: string) => (isActive ? tint : baseInk);
  const capsuleStrokeOp = (isActive: boolean) => (isActive ? "0.65" : dark ? "0.12" : "0.10");
  const capsuleInk = (isActive: boolean, tint: string) => (isActive ? tint : textPrimary);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="334" viewBox="0 0 340 334">
  <defs>
    <clipPath id="cc-card-clip">
      <rect x="12" y="10" width="316" height="304" rx="28"/>
    </clipPath>
    <linearGradient id="cc-glass-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${dark ? "#FFFFFF" : "#FFFFFF"}" stop-opacity="${dark ? "0.105" : "0.86"}"/>
      <stop offset="100%" stop-color="${dark ? "#FFFFFF" : "#F2F2F7"}" stop-opacity="${dark ? "0.045" : "0.74"}"/>
    </linearGradient>
    <radialGradient id="cc-ambient" cx="0.20" cy="0.16" r="0.70">
      <stop offset="0%" stop-color="${appTint.primary}" stop-opacity="${dark ? "0.26" : "0.14"}"/>
      <stop offset="100%" stop-color="${appTint.secondary}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cc-glass-rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${dark ? "#FFFFFF" : "#FFFFFF"}" stop-opacity="${dark ? "0.22" : "0.95"}"/>
      <stop offset="100%" stop-color="${dark ? "#FFFFFF" : "#000000"}" stop-opacity="${dark ? "0.06" : "0.09"}"/>
    </linearGradient>
    <linearGradient id="cc-art-grad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${appTint.primary}"/>
      <stop offset="100%" stop-color="${appTint.secondary}"/>
    </linearGradient>
  </defs>

  <!-- Unified iOS Control Center Frosted Glass Card -->
  <rect x="12" y="10" width="316" height="304" rx="28" fill="url(#cc-glass-bg)"/>
  <g clip-path="url(#cc-card-clip)">
    <rect x="12" y="10" width="316" height="304" fill="url(#cc-ambient)"/>
  </g>
  <rect x="12" y="10" width="316" height="304" rx="28" fill="none" stroke="url(#cc-glass-rim)" stroke-width="1"/>

  ${
    props.lastActionLabel
      ? `<!-- Floating Action Feedback Pill -->
  <rect x="108" y="2" width="124" height="19" rx="9.5" fill="${dark ? "#000000" : "#1C1C1E"}" fill-opacity="0.88" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="0.75"/>
  <text x="170" y="14.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" fill="#FFFFFF">${esc(props.lastActionLabel)}</text>`
      : ""
  }

  <!-- Zone 1: Now Playing Header -->
  <rect x="26" y="28" width="48" height="48" rx="12" fill="url(#cc-art-grad)" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="1"/>
  ${artworkGlyph}

  <circle cx="90" cy="38" r="3" fill="${statusDotColor}"/>
  <text x="98" y="41.5" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="10" font-weight="600" fill="${textMuted}">${esc(truncateText(eyebrow, 25))}</text>
  <text x="86" y="59.5" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="14.5" font-weight="700" letter-spacing="-0.25" fill="${textPrimary}">${esc(titleLine)}</text>
  <text x="86" y="74.5" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="11" font-weight="500" fill="${textMuted}">${esc(subLine)}</text>

  <!-- AirPlay / Route Circular Glass Badge -->
  <circle cx="296" cy="48" r="15" fill="${baseInk}" fill-opacity="${dark ? "0.09" : "0.06"}" stroke="${baseInk}" stroke-opacity="${dark ? "0.14" : "0.10"}" stroke-width="0.9"/>
  <path d="M291.2 49.5 A6.5 6.5 0 1 1 300.8 49.5" fill="none" stroke="${routeColor}" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M293.4 47.4 A3.6 3.6 0 1 1 298.6 47.4" fill="none" stroke="${routeColor}" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M293.5 53 L296 49.5 L298.5 53 Z" fill="${routeColor}" stroke="${routeColor}" stroke-width="0.8" stroke-linejoin="round"/>

  <!-- Zone 2: iOS Lock Screen Scrubber -->
  <rect x="26" y="94" width="288" height="5" rx="2.5" fill="${baseInk}" fill-opacity="${dark ? "0.16" : "0.12"}"/>
  ${
    progressWidth > 0
      ? `<rect x="26" y="94" width="${progressWidth}" height="5" rx="2.5" fill="${isSeeking ? appleBlue : textPrimary}" fill-opacity="${isSeeking ? "0.95" : "0.88"}"/>`
      : ""
  }
  ${
    hasDuration
      ? `<circle cx="${26 + progressWidth}" cy="96.5" r="4.5" fill="${isSeeking ? appleBlue : textPrimary}"/>`
      : ""
  }
  <text x="26" y="114" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" style="font-variant-numeric: tabular-nums" fill="${textMuted}">${esc(leftTime)}</text>
  <text x="314" y="114" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="600" style="font-variant-numeric: tabular-nums" fill="${textMuted}">${esc(rightTime)}</text>

  <!-- Zone 3: Floating SF-Style Transport Controls -->
  ${active("previous") ? `<circle cx="50" cy="160" r="19" fill="${appleBlue}" fill-opacity="0.22"/>` : ""}
  <rect x="41.5" y="152.5" width="2.5" height="15" rx="1.25" fill="${active("previous") ? appleBlue : textPrimary}"/>
  <path d="M46 160 L57.5 153 V167 Z" fill="${active("previous") ? appleBlue : textPrimary}" stroke="${active("previous") ? appleBlue : textPrimary}" stroke-width="1.4" stroke-linejoin="round"/>
  <text x="50" y="194" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${textMuted}" fill-opacity="0.5">&lt;</text>

  ${active("rewind") ? `<circle cx="104" cy="160" r="19" fill="${appleBlue}" fill-opacity="0.22"/>` : ""}
  <path d="M97 151.5 A11.5 11.5 0 1 1 92.6 161.5" fill="none" stroke="${active("rewind") ? appleBlue : textPrimary}" stroke-width="1.9" stroke-linecap="round"/>
  <path d="M97.2 147.8 L93.2 151.8 L98.3 153.8" fill="none" stroke="${active("rewind") ? appleBlue : textPrimary}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="104" y="163.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="800" fill="${active("rewind") ? appleBlue : textPrimary}">15</text>
  <text x="104" y="194" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${textMuted}" fill-opacity="0.5">,</text>

  <circle cx="170" cy="160" r="26" fill="${active("play_pause") ? appleBlue : baseInk}" fill-opacity="${active("play_pause") ? "0.26" : dark ? "0.13" : "0.08"}" stroke="${active("play_pause") ? appleBlue : "#FFFFFF"}" stroke-opacity="${active("play_pause") ? "0.75" : dark ? "0.18" : "0.65"}" stroke-width="1"/>
  ${
    isPlaying
      ? `<rect x="163" y="151" width="4.8" height="18" rx="1.8" fill="${active("play_pause") ? appleBlue : textPrimary}"/>
         <rect x="172.2" y="151" width="4.8" height="18" rx="1.8" fill="${active("play_pause") ? appleBlue : textPrimary}"/>`
      : `<path d="M165 150.5 L180.5 160 L165 169.5 Z" fill="${active("play_pause") ? appleBlue : textPrimary}" stroke="${active("play_pause") ? appleBlue : textPrimary}" stroke-width="2" stroke-linejoin="round"/>`
  }
  <text x="170" y="194" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${textMuted}" fill-opacity="0.5">Space</text>

  ${active("fast_forward") ? `<circle cx="236" cy="160" r="19" fill="${appleBlue}" fill-opacity="0.22"/>` : ""}
  <path d="M243 151.5 A11.5 11.5 0 1 0 247.4 161.5" fill="none" stroke="${active("fast_forward") ? appleBlue : textPrimary}" stroke-width="1.9" stroke-linecap="round"/>
  <path d="M242.8 147.8 L246.8 151.8 L241.7 153.8" fill="none" stroke="${active("fast_forward") ? appleBlue : textPrimary}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="236" y="163.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="800" fill="${active("fast_forward") ? appleBlue : textPrimary}">15</text>
  <text x="236" y="194" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${textMuted}" fill-opacity="0.5">.</text>

  ${active("next") ? `<circle cx="290" cy="160" r="19" fill="${appleBlue}" fill-opacity="0.22"/>` : ""}
  <path d="M294 160 L282.5 153 V167 Z" fill="${active("next") ? appleBlue : textPrimary}" stroke="${active("next") ? appleBlue : textPrimary}" stroke-width="1.4" stroke-linejoin="round"/>
  <rect x="296" y="152.5" width="2.5" height="15" rx="1.25" fill="${active("next") ? appleBlue : textPrimary}"/>
  <text x="290" y="194" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${textMuted}" fill-opacity="0.5">&gt;</text>

  <!-- Zone 4: iOS Control Center Volume Slider -->
  ${volReadout ? `<text x="266" y="213" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9" font-weight="600" style="font-variant-numeric: tabular-nums" fill="${props.volumeMuted ? appleRed : textMuted}">${esc(volReadout)}</text>` : ""}
  <!-- Left Speaker -->
  <path d="M28 221.5 H32 L37 217.5 V230.5 L32 226.5 H28 Z" fill="${props.volumeMuted ? appleRed : textMuted}" stroke="${props.volumeMuted ? appleRed : textMuted}" stroke-width="1.2" stroke-linejoin="round"/>
  ${props.volumeMuted ? `<line x1="27" y1="217" x2="39" y2="231" stroke="${appleRed}" stroke-width="1.8" stroke-linecap="round"/>` : ""}

  <!-- Continuous Volume Track -->
  <rect x="52" y="220.5" width="214" height="7" rx="3.5" fill="${baseInk}" fill-opacity="${dark ? "0.16" : "0.12"}"/>
  ${
    volFillWidth > 0
      ? `<rect x="52" y="220.5" width="${volFillWidth}" height="7" rx="3.5" fill="${isVolActive ? appleBlue : textPrimary}" fill-opacity="${isVolActive ? "0.95" : "0.88"}"/>`
      : ""
  }
  ${
    !props.volumeMuted && volPct !== undefined && volPct > 0
      ? `<circle cx="${52 + volFillWidth}" cy="224" r="5" fill="${isVolActive ? appleBlue : textPrimary}"/>`
      : ""
  }

  <!-- Right Speaker + Waves -->
  <path d="M276 221.5 H280 L285 217.5 V230.5 L280 226.5 H276 Z" fill="${textMuted}" stroke="${textMuted}" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M288.2 220.5 A4.5 4.5 0 0 1 288.2 227.5" fill="none" stroke="${textMuted}" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M291.2 218 A7.8 7.8 0 0 1 291.2 230" fill="none" stroke="${textMuted}" stroke-width="1.4" stroke-linecap="round"/>

  <!-- Zone 5: Apple TV Bottom Utility Capsules -->
  <!-- Mute (M) -->
  <rect x="26" y="254" width="66" height="38" rx="19" fill="${capsuleFill(Boolean(props.volumeMuted || active("mute")), appleRed)}" fill-opacity="${capsuleFillOp(Boolean(props.volumeMuted || active("mute")))}" stroke="${capsuleStroke(Boolean(props.volumeMuted || active("mute")), appleRed)}" stroke-opacity="${capsuleStrokeOp(Boolean(props.volumeMuted || active("mute")))}" stroke-width="1"/>
  <path d="M51 264.5 H54 L58 261 V271 L54 267.5 H51 Z" fill="${capsuleInk(Boolean(props.volumeMuted || active("mute")), appleRed)}" stroke="${capsuleInk(Boolean(props.volumeMuted || active("mute")), appleRed)}" stroke-width="1" stroke-linejoin="round"/>
  <line x1="61" y1="262.5" x2="66" y2="269.5" stroke="${capsuleInk(Boolean(props.volumeMuted || active("mute")), appleRed)}" stroke-width="1.5" stroke-linecap="round"/>
  <line x1="66" y1="262.5" x2="61" y2="269.5" stroke="${capsuleInk(Boolean(props.volumeMuted || active("mute")), appleRed)}" stroke-width="1.5" stroke-linecap="round"/>
  <text x="59" y="284.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${props.volumeMuted || active("mute") ? appleRed : textMuted}">Mute · M</text>

  <!-- Captions (C) -->
  <rect x="100" y="254" width="66" height="38" rx="19" fill="${capsuleFill(active("captions"), appleBlue)}" fill-opacity="${capsuleFillOp(active("captions"))}" stroke="${capsuleStroke(active("captions"), appleBlue)}" stroke-opacity="${capsuleStrokeOp(active("captions"))}" stroke-width="1"/>
  <rect x="124" y="261" width="18" height="11.5" rx="2.5" fill="none" stroke="${capsuleInk(active("captions"), appleBlue)}" stroke-width="1.4"/>
  <line x1="127.5" y1="265.2" x2="132" y2="265.2" stroke="${capsuleInk(active("captions"), appleBlue)}" stroke-width="1.3" stroke-linecap="round"/>
  <line x1="134.5" y1="265.2" x2="138.5" y2="265.2" stroke="${capsuleInk(active("captions"), appleBlue)}" stroke-width="1.3" stroke-linecap="round"/>
  <line x1="127.5" y1="268.6" x2="138.5" y2="268.6" stroke="${capsuleInk(active("captions"), appleBlue)}" stroke-width="1.3" stroke-linecap="round"/>
  <text x="133" y="284.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${active("captions") ? appleBlue : textMuted}">CC · C</text>

  <!-- Audio Track (T) -->
  <rect x="174" y="254" width="66" height="38" rx="19" fill="${capsuleFill(active("audio_track"), appleBlue)}" fill-opacity="${capsuleFillOp(active("audio_track"))}" stroke="${capsuleStroke(active("audio_track"), appleBlue)}" stroke-opacity="${capsuleStrokeOp(active("audio_track"))}" stroke-width="1"/>
  <line x1="199" y1="264" x2="199" y2="269.5" stroke="${capsuleInk(active("audio_track"), appleBlue)}" stroke-width="1.8" stroke-linecap="round"/>
  <line x1="204.3" y1="261.2" x2="204.3" y2="272" stroke="${capsuleInk(active("audio_track"), appleBlue)}" stroke-width="1.8" stroke-linecap="round"/>
  <line x1="209.6" y1="262.8" x2="209.6" y2="270.6" stroke="${capsuleInk(active("audio_track"), appleBlue)}" stroke-width="1.8" stroke-linecap="round"/>
  <line x1="215" y1="264.6" x2="215" y2="268.8" stroke="${capsuleInk(active("audio_track"), appleBlue)}" stroke-width="1.8" stroke-linecap="round"/>
  <text x="207" y="284.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${active("audio_track") ? appleBlue : textMuted}">Audio · T</text>

  <!-- Stop (X) -->
  <rect x="248" y="254" width="66" height="38" rx="19" fill="${capsuleFill(active("stop"), appleRed)}" fill-opacity="${capsuleFillOp(active("stop"))}" stroke="${capsuleStroke(active("stop"), appleRed)}" stroke-opacity="${capsuleStrokeOp(active("stop"))}" stroke-width="1"/>
  <rect x="275.5" y="261.2" width="11" height="11" rx="2.5" fill="${capsuleInk(active("stop"), appleRed)}"/>
  <text x="281" y="284.5" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="8.5" font-weight="600" fill="${active("stop") ? appleRed : textMuted}">Stop · X</text>

  <!-- Quiet Footer Hint -->
  <text x="170" y="327" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9" font-weight="500" fill="${textMuted}" fill-opacity="0.65">⌥1/2/3 Vol 15·35·60%   •   ⌘M D-Pad   •   / Type</text>
</svg>`;

  return `![Media Deck HUD](data:image/svg+xml;utf8,${encodeURIComponent(svg)}?raycast-width=326&raycast-height=320)`;
}
