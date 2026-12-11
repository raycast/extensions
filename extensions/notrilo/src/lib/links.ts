/** notrilo:// links the Notrilo desktop app (Mac and Windows) handles (apps/desktop/src/lib/deeplinks.ts). */
export const recordLink = () => "notrilo://record";
export const noteLink = (meetingId: string) => `notrilo://notes/${encodeURIComponent(meetingId)}`;
export const askLink = () => "notrilo://ask";

export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
