import { serverUrl } from "../api/client";
import type { StopTimerResult, TimerState } from "../api/types";

/** 45 → "45min", 72 → "1h12", 120 → "2h". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h${String(rest).padStart(2, "0")}` : `${h}h`;
}

/**
 * Minutos desde o início do timer. A diferença entre o relógio do servidor e o daqui é medida
 * quando o estado chegou (`fetchedAt`), para o tempo não sair torto se um dos dois estiver adiantado.
 */
export function elapsedMinutes(state: TimerState, fetchedAt: number, now = Date.now()): number {
  if (!state.active) return 0;
  const serverNow = Date.parse(state.now) + (now - fetchedAt);
  return (serverNow - Date.parse(state.active.startedAt)) / 60_000;
}

/** Frase curta para o HUD depois de parar o timer. */
export function stoppedMessage(result: StopTimerResult): string {
  if (result.discarded) return `${result.gameName}: under 1 min, session discarded`;
  const { session, dayTotalMinutes, streak } = result;
  const parts = [`${session.gameName} · ${formatMinutes(session.minutes)} logged`];
  parts.push(`today ${formatMinutes(dayTotalMinutes)}`);
  if (streak.current > streak.before) parts.push(`streak ${streak.current} 🔥`);
  return parts.join(" · ");
}

export function coverUrl(
  imageId: string | null,
  size: "cover_small" | "cover_big" = "cover_small",
): string | undefined {
  return imageId ? `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg` : undefined;
}

/** Uma página do site (ex.: "/forecast"). */
export function siteUrl(path: string): string {
  return `${serverUrl()}${path}`;
}

export function gameUrl(igdbId: number): string {
  return siteUrl(`/game/${igdbId}`);
}

/** Segundos do IGDB em horas ("12h", "1h30"); undefined sem tempo. */
export function formatSeconds(seconds: number | null | undefined): string | undefined {
  return seconds ? formatMinutes(Math.round(seconds / 60)) : undefined;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-03-14" → "Mar 14, 2027" (sem o ano, se for o de `today`). */
export function formatDate(iso: string, today?: string): string {
  const [year, month, day] = iso.split("-");
  const label = `${MONTHS[Number(month) - 1]} ${Number(day)}`;
  return today && today.slice(0, 4) === year ? label : `${label}, ${year}`;
}
