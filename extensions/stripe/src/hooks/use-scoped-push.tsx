import { useNavigation } from "@raycast/api";
import { useCallback, type ReactNode } from "react";
import { ProfileContext } from "@src/contexts/profile-context";
import { useProfileContext } from "@src/hooks/use-profile-context";

/**
 * Raycast mounts pushed views at the navigation root, outside the command's
 * providers. This push re-provides the caller's profile context so the pushed
 * view is pinned to the account and environment it was opened from.
 */
export const useScopedPush = () => {
  const { push, pop } = useNavigation();
  const context = useProfileContext();

  const scopedPush = useCallback(
    (element: ReactNode) =>
      push(<ProfileContext.Provider value={{ ...context, isPinned: true }}>{element}</ProfileContext.Provider>),
    [push, context],
  );

  return { push: scopedPush, pop };
};
