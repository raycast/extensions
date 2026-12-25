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

  if (!workspaceRoot) {
    return {
      cleared: false,
      candidate_name: candidateName,
      error: "WORKSPACE_DIRECTORY_NOT_CONFIGURED",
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
  const executionError = !res.ok
    ? res.error || "CLI_EXECUTION_FAILED"
    : payload.error
      ? String(payload.error)
      : null;

  return {
    cleared: res.ok && payload.cleared === true && !executionError,
    candidate_name: String(payload.candidate_name || candidateName),
    engine_mode: String(payload.engine_mode || "Mode_B_pure_stdlib"),
    conflicts,
    error: executionError,
  };
}
