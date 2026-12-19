import { readOpencodeAuthToken } from "./opencode-auth.ts";

/** Whether `candidate` is the one OpenCode currently has configured for `providerKey`. */
export function isOpenCodeActiveToken(candidate: string, providerKey: string): boolean {
  if (candidate === "") return false;
  const configured = readOpencodeAuthToken(providerKey);
  return configured !== null && configured.trim() === candidate.trim();
}
