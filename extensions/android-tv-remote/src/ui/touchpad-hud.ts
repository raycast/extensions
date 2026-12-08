import { environment } from "@raycast/api";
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

  const statusDotColor = !props.connected ? "#F59E0B" : props.poweredOn ? green : "#94A3B8";
  const topLabel = props.lastActionLabel
    ? props.lastActionLabel
    : !props.connected
      ? "Connecting…"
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
  <rect x="114" y="4" width="112" height="22" rx="11" fill="${baseInk}" fill-opacity="${surfaceOpacity}" stroke="${baseInk}" stroke-opacity="0.08" stroke-width="1"/>
  <circle cx="128" cy="15" r="3.5" fill="${props.lastAction ? accent : statusDotColor}"/>
  <text x="175" y="19" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="10.5" font-weight="600" fill="${props.lastAction ? accent : textMuted}">${esc(topLabel)}</text>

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
  <text x="170" y="320" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="9.5" font-weight="500" fill="${textMuted}" fill-opacity="0.8">O Settings  •  P Power  •  , . Seek  •  C Captions  •  / Search</text>
</svg>`;

  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}?raycast-width=326&raycast-height=320`;
  return `![Remote Map](${uri})`;
}
