import { usePromise } from "@raycast/utils";
import { ensureCredentials } from "@/modules/boxd/lib/auth";
import type { AuthResult } from "@/modules/boxd/types/auth";

export function useAuth(): AuthResult {
  const { error, isLoading, revalidate } = usePromise(ensureCredentials, []);
  const isVerified = !isLoading && error === undefined;
  return { isVerified, error, isLoading, revalidate };
}
