type Rates = { rate_down?: number; rate_up?: number };
export type Connection = Rates & { state: string; media?: string };
export type Sample = Rates & { time: number };
export type SystemInfo = {
  firmware_version?: string;
  uptime_val?: number;
  uptime?: string;
  sensors?: { name: string; value: number }[];
  temp_cpum?: number;
  temp_cpub?: number;
  temp_sw?: number;
};

export function temperatures(system: SystemInfo) {
  const sensors = system.sensors?.filter(({ value }) => Number.isFinite(value));
  if (sensors?.length) return sensors;
  return [
    { name: "CPU M", value: system.temp_cpum },
    { name: "CPU B", value: system.temp_cpub },
    { name: "Commutateur", value: system.temp_sw },
  ].filter(({ value }) => Number.isFinite(value));
}

export function uptime(system: SystemInfo) {
  const seconds = system.uptime_val;
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return system.uptime || "Indisponible";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (!minutes) return `${seconds} s`;
  return [days && `${days} j`, hours && `${hours % 24} h`, `${minutes % 60} min`].filter(Boolean).join(" ");
}

const kilobyteFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const megabyteFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

// Freebox OS reports bytes per second. Use decimal units for both live rates and history.
export function speed(bytes?: number) {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  return bytes >= 1_000_000
    ? `${megabyteFormat.format(bytes / 1_000_000)} Mo/s`
    : `${kilobyteFormat.format(bytes / 1_000)} ko/s`;
}

export function stateLabel(state: string) {
  const labels: Record<string, string> = {
    up: "En ligne",
    down: "Hors ligne",
    going_up: "Connexion en cours",
    going_down: "Déconnexion en cours",
  };
  return labels[state] ?? "État inconnu";
}

// One column per hour, including gaps before a recent reboot.
export function chart(samples: Sample[], end: number, field: keyof Rates) {
  const peaks = Array<number>(24).fill(-1);
  for (const sample of samples) {
    const rate = sample[field];
    const elapsed = end - sample.time;
    if (rate == null || !Number.isFinite(rate) || !(elapsed >= 0 && elapsed <= 86400)) continue;
    const index = Math.min(23, Math.floor((86400 - elapsed) / 3600));
    peaks[index] = Math.max(peaks[index], rate);
  }
  const max = Math.max(...peaks);
  if (max < 0) return "Aucune donnée";
  const bars = peaks.map((p) => (p < 0 ? "·" : p === 0 ? "_" : "▁▂▃▄▅▆▇█"[Math.ceil((8 * p) / max) - 1]));
  return `\`${bars.join("")}\`  \nMaximum de ${speed(max)}`;
}
