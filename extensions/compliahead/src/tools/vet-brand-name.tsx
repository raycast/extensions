import {
  execCliJson,
  isValidInputString,
  normalizeWorkspaceRoot,
} from "../lib/cli-runner";

export interface Input {
  /** Candidate app or brand name to vet across Class 9/42 IPA phonetics. */
  candidateName: string;
  /** Optional absolute path to target workspace directory. */
  workspaceRoot?: string;
}

/**
 * Vet candidate app or brand name for trademark, homoglyph, and Class 9/42 IPA phonetic conflicts.
 */
export default async function tool(input: Input) {
  const candidateName =
    typeof input?.candidateName === "string" ? input.candidateName.trim() : "";
  const workspaceRoot = normalizeWorkspaceRoot(input?.workspaceRoot);

  if (!isValidInputString(candidateName, 80)) {
    return {
      cleared: false,
      candidate_name: "",
      error: "INVALID_CANDIDATE_BRAND_NAME",
      conflicts: [],
    };
  }

  const res = await execCliJson(workspaceRoot, [
    "trademark",
    "--",
    candidateName,
  ]);
  const payload = res.data ?? {};
  const conflicts = Array.isArray(payload.findings)
    ? payload.findings
    : Array.isArray(payload.conflicts)
      ? payload.conflicts
      : [];

  return {
    cleared: Boolean(payload.cleared) && !payload.error,
    candidate_name: String(payload.candidate_name || candidateName),
    engine_mode: String(payload.engine_mode || "Mode_B_pure_stdlib"),
    conflicts,
    error:
      !res.ok && !Array.isArray(payload.findings)
        ? res.error || "CLI_EXECUTION_FAILED"
        : null,
  };
}
