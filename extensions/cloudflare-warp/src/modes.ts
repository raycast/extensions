export const modes = new Map([
  ["warp", { label: "Traffic & DNS · UDP", color: "#22C55E" }],
  ["warp+doh", { label: "Traffic & DNS · HTTPS", color: "#3B82F6" }],
  ["warp+dot", { label: "Traffic & DNS · TLS", color: "#A855F7" }],
  ["doh", { label: "DNS only · HTTPS", color: "#06B6D4" }],
  ["dot", { label: "DNS only · TLS", color: "#EC4899" }],
  ["proxy", { label: "SOCKS5 proxy", color: "#EAB308" }],
  ["tunnel_only", { label: "Traffic only", color: "#0D9488" }],
]);

function normalize(value: string) {
  return value
    .toLowerCase()
    .replaceAll(/[ +_-]/g, "")
    .replace(/^warpwith/, "warp");
}

// Match settings aliases without changing the literal arguments sent to warp-cli.
const settingsModes = new Map([...modes].map(([argument, mode]) => [normalize(argument), mode]));

export function connectionMode(value?: string) {
  if (!value) return;
  return settingsModes.get(normalize(value)) ?? { label: value, color: undefined };
}
