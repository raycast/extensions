/** What to tell someone about a component's licence, in one place so every view says the same. */

export interface Licensed {
  license: string | null;
  licenseRestricted: boolean;
}

export type LicenceStanding = "permissive" | "restricted" | "unknown";

export function licenceStanding({ license, licenseRestricted }: Licensed): LicenceStanding {
  if (!license) return "unknown";
  return licenseRestricted ? "restricted" : "permissive";
}

/** One line for a tooltip or a toast. */
export function licenceSummary(card: Licensed): string {
  switch (licenceStanding(card)) {
    case "unknown":
      return "License unknown: use it as a reference only";
    case "restricted":
      return `${card.license}: check its terms before reuse`;
    case "permissive":
      return `${card.license}: keep its notice`;
  }
}

/** The same, as an instruction to a coding agent. */
export function licenceInstruction(card: Licensed): string {
  switch (licenceStanding(card)) {
    case "unknown":
      return "License: unknown. Use the code as a reference only; do not copy it.";
    case "restricted":
      return `License: ${card.license}. Check its terms before you reuse the code, and keep the license notice.`;
    case "permissive":
      return `License: ${card.license}. Keep the license notice when you copy code.`;
  }
}

/** Catalog entries carry a licence name only, so anything not on this list counts as restricted. */
const PERMISSIVE = new Set(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"]);

export const catalogLicence = (license: string): Licensed => ({
  license,
  licenseRestricted: !PERMISSIVE.has(license),
});
