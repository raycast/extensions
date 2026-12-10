/**
 * Text for confirmation dialogs of actions that change Stripe data. Every dialog states the account
 * (profile name) and the environment, and Live mode is called out in the title.
 * No Raycast imports: unit tested in mutation-summary.test.ts.
 */

export type MutationEnvironment = "test" | "live";

export type MutationSummary = {
  /** What happens, e.g. "Refund $12.50 to jane@example.com". */
  title: string;
  /** Extra facts, one per line: amount, customer, ids. Empty values are dropped. */
  details?: Array<string | null | undefined | false>;
  profileName?: string | null;
  environment: MutationEnvironment;
  /** Extra line shown in Live mode only. Defaults to {@link LIVE_WARNING}; pass null to omit it. */
  liveWarning?: string | null;
};

export const LIVE_WARNING = "Live mode affects real customers and money.";

export const getEnvironmentName = (environment: MutationEnvironment): string =>
  environment === "live" ? "Live mode" : "Test mode";

/** "Account: Acme · Live mode". */
export const formatAccountLine = (profileName: string | null | undefined, environment: MutationEnvironment): string =>
  `Account: ${profileName?.trim() || "Unnamed profile"} · ${getEnvironmentName(environment)}`;

/** Prefixes the title with "[Live]" in Live mode, so real-money actions stand out. */
export const formatMutationTitle = (title: string, environment: MutationEnvironment): string =>
  environment === "live" ? `[Live] ${title}` : `[Test] ${title}`;

export const formatMutationMessage = ({
  details = [],
  profileName,
  environment,
  liveWarning = LIVE_WARNING,
}: MutationSummary): string => {
  const lines = details.filter((line): line is string => typeof line === "string" && line.length > 0);
  lines.push(formatAccountLine(profileName, environment));
  if (environment === "live" && liveWarning) lines.push(liveWarning);
  return lines.join("\n");
};
