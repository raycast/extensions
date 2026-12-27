import type { Speed } from "./traffic";

type Panel = {
  label: string;
  description: string;
  gateway: string;
  address: string;
  duration?: string;
  traffic?: Speed[];
  mode: "connected" | "offline" | "pending" | "error";
  dark: boolean;
};

const icons = {
  connected: { color: "#00A17B", path: "M12 2 3.5 5v6q0 7 8.5 11 8.5-4 8.5-11V5Z M8 12l3 3 5-6" },
  offline: { color: "#5285DB", path: "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3" },
  pending: { color: "#E49A22", path: "M20 5v6h-6M20 11a8 8 0 1 0-1 6" },
  error: { color: "#E45D50", path: "M12 2 3.5 5v6q0 7 8.5 11 8.5-4 8.5-11V5Z M12 8v5M12 16v.1" },
};

function escapeXml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function compactHost(gateway: string) {
  const host = gateway.replace(/^https:\/\//i, "").replace(/\/$/, "");
  const chars = Array.from(host);
  const width = chars.reduce(
    (total, ch) => total + (/[MW@%]|[^\x20-\x7E]/.test(ch) ? 14 : /[A-Z]/.test(ch) ? 11 : 8.5),
    0,
  );
  if (width <= 238) return host;
  const count = Math.floor((216 * chars.length) / width);
  return chars.slice(0, Math.ceil(count * 0.6)).join("") + "…" + chars.slice(-Math.floor(count * 0.4)).join("");
}

export function formatSpeed(value: number | undefined) {
  if (value === undefined) return "—";
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(unit && value < 100 ? 1 : 0)} ${units[unit]}`;
}

function speedPanel(history: Speed[], dark: boolean, muted: string) {
  const metrics = [
    { key: "down", title: "Download", color: dark ? "#45DDB4" : "#008C70", x: 48 },
    { key: "up", title: "Upload", color: dark ? "#7BB6FF" : "#2570D8", x: 380 },
  ] as const;
  const alt: string[] = [];
  const svg = metrics
    .map(({ key, title, color, x }) => {
      const value = formatSpeed(history.at(-1)?.[key]);
      alt.push(title + " " + value);
      const peak = Math.max(1, ...history.map((s) => s[key]));
      const points = history
        .map((sample, i) => {
          const y = 32 - Math.round((sample[key] * 30) / peak);
          return `${280 - (history.length - 1 - i) * 4},${y}`;
        })
        .join(" ");
      return `<g transform="translate(${x} 249)">
      <path d="M7 0v13m-5-5 5 5 5-5" transform="rotate(${key === "up" ? 180 : 0} 7 7)" stroke="${color}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="21" y="12" font-size="13" fill="${muted}">${title}</text>
      <text y="39" font-size="20" font-weight="600" style="font-variant-numeric: tabular-nums">${value}</text>
      <path d="M164 32H280" stroke="${muted}" stroke-opacity=".15"/>
      <polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    </g>`;
    })
    .join("");
  return { alt, svg: `<path d="M40 228H660M350 250v40" stroke="${muted}" stroke-opacity=".19"/>${svg}` };
}

export function statusPanel({ label, description, gateway, address, duration, traffic = [], mode, dark }: Panel) {
  const ink = dark ? "#F2F5FB" : "#192638";
  const muted = dark ? "#B7C2D4" : "#647186";
  const { color, path } = icons[mode];
  const accent = dark && mode === "connected" ? "#45DDB4" : color;
  const rows = [
    ["Gateway", compactHost(gateway)],
    ["Protocol", "SOCKS5"],
    ["Local Proxy", address],
  ];
  if (duration) rows.push(["Duration", duration]);

  const speeds = mode === "connected" ? speedPanel(traffic, dark, muted) : undefined;
  const spacing = speeds ? 44 : 50;
  // Keep both columns on one baseline across Raycast window sizes.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="320" viewBox="0 0 700 320">
  <g font-family="-apple-system, BlinkMacSystemFont, Helvetica Neue, sans-serif" fill="${ink}">
    <g transform="translate(0 ${speeds ? -43 : 0})">
    <g transform="translate(150 118)">
      <circle r="50" fill="${accent}" fill-opacity="0.06"/>
      <circle r="42" fill="${accent}" fill-opacity="0.12"/>
      <path transform="translate(-22 -22) scale(1.833)" d="${path}" fill="none" stroke="${accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <g text-anchor="middle">
        <text y="86" font-size="${label.length > 14 ? 22 : 27}" font-weight="700" letter-spacing="-0.8">${escapeXml(label)}</text>
        <text y="111" font-size="14" fill="${muted}">${escapeXml(description)}</text>
      </g>
    </g>
    ${rows
      .map(
        (
          [name, value],
          i,
        ) => `<g transform="translate(0 ${165 + (i - (rows.length - 1) / 2) * spacing})" font-size="14">
      ${i ? `<path d="M310 ${-5 - spacing / 2}H660" stroke="${muted}" stroke-opacity="0.19"/>` : ""}
      <text x="310" fill="${muted}">${name}</text>
      <text x="660" text-anchor="end" font-weight="500" ${i >= 2 ? 'font-family="Menlo, monospace"' : ""}>${escapeXml(value)}</text>
    </g>`,
      )
      .join("")}
  </g>
  ${speeds?.svg ?? ""}
  </g></svg>`;
  const alt = [label, description, ...rows.map((row) => row.join(" ")), ...(speeds?.alt ?? [])]
    .join(" · ")
    .replace(/[[\]\\<>\r\n]/g, "");
  return `![${alt}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}
