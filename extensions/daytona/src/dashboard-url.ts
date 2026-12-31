export const DASHBOARD_URL = "https://app.daytona.com/dashboard";
export const V0_DASHBOARD_URL = "https://app.daytona.io/dashboard";

export function getSandboxUrl(sandboxId: string): string {
  return `${DASHBOARD_URL}/sandboxes/${encodeURIComponent(sandboxId)}`;
}

export function getWebTerminalUrl(sandboxId: string): string {
  return `${getSandboxUrl(sandboxId)}?tab=terminal`;
}
