export function secondsToTime(secondsToDisplay: number): string {
  if (secondsToDisplay <= 0) {
    return "00:00";
  }
  const minutes = Math.floor(secondsToDisplay / 60);
  const seconds = Math.floor(secondsToDisplay % 60);
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}
