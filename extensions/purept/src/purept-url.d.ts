export function isDeepLinkableTarget(rawSource?: string): boolean;
export function buildOpenURL(): string;
export function buildErrorsURL(): string;
export function buildStatusURL(): string;
export function buildCreateURL(): string;
export function buildAddTorrentURL(options?: {
  url?: string;
  dir?: string;
  labels?: string[] | string;
  paused?: boolean;
}): string;
