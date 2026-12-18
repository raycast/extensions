/**
 * The quota ring beside a percentage. Same geometry as @raycast/utils' getProgressIcon, but the
 * arc has round ends, like the card's quota bars.
 */
const SIZE = 100;
const STROKE = 10;
/** The coloured part is a little heavier than the track, so the quota reads at a glance. */
const ARC_STROKE = 14;
const RADIUS = SIZE / 2 - 5 - STROKE / 2;

function point(angle: number): string {
  const radians = ((angle - 90) * Math.PI) / 180;
  const x = SIZE / 2 + RADIUS * Math.cos(radians);
  const y = SIZE / 2 + RADIUS * Math.sin(radians);
  return `${x.toFixed(3)} ${y.toFixed(3)}`;
}

/** `progress` runs from 0 to 1; the arc starts at 12 o'clock and runs clockwise. */
export function progressRingSvg(progress: number, color: string, track: string, trackOpacity = 0.1): string {
  const p = Math.max(0, Math.min(1, progress));
  const full = p >= 1;
  const circle = `<circle cx="50" cy="50" r="${RADIUS}" stroke-width="${full ? ARC_STROKE : STROKE}" stroke="${full ? color : track}" opacity="${full ? 1 : trackOpacity}" fill="none"/>`;
  const end = p * 360;
  const arc =
    p > 0 && !full
      ? `<path d="M ${point(0)} A ${RADIUS} ${RADIUS} 0 ${end > 180 ? 1 : 0} 1 ${point(end)}" stroke="${color}" stroke-width="${ARC_STROKE}" stroke-linecap="round" fill="none"/>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}px" height="${SIZE}px">${circle}${arc}</svg>`;
}

export function progressRingDataUri(progress: number, color: string, track: string): string {
  return `data:image/svg+xml,${encodeURIComponent(progressRingSvg(progress, color, track))}`;
}
