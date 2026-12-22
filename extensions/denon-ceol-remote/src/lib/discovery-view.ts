import { DiscoveryCandidate } from "./discovery";

function isUsefulMetadata(value: string): boolean {
  const normalizedValue = value.trim().toLowerCase();
  return normalizedValue !== "" && normalizedValue !== "unknown";
}

export function formatDiscoverySubtitle(candidate: DiscoveryCandidate): string {
  const sourceLabel = candidate.source === "ssdp" ? "SSDP" : "Bonjour";
  return [candidate.manufacturer, candidate.modelName, sourceLabel]
    .filter(isUsefulMetadata)
    .join(" • ");
}
