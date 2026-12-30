import { BastionPreset, BastionStatus } from "./status";

/**
 * The link that asks Bastion to start a saved preset. Bastion checks the token and starts
 * only the preset as saved; a Locked one opens Bastion to be started there.
 * Must match Packages/BastionCore/Sources/BastionCore/Integrations/IntegrationLink.swift.
 */
export function startLink(status: BastionStatus, preset: BastionPreset, token: string): string {
  const query = new URLSearchParams({ preset: preset.id, token });
  return `${status.linkScheme}://start?${query.toString()}`;
}
