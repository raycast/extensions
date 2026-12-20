import { showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";

import {
  type CurrentUser,
  AuthExpiredError,
  getCurrentUser,
  login as loginWith2Libra,
  logout as logoutFrom2Libra,
  subscribeAuthChange,
} from "./auth";
import { UI } from "./strings";

export interface AuthState {
  user?: CurrentUser;
  isChecking: boolean;
  isLoggingIn: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<CurrentUser>();
  const [isChecking, setIsChecking] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeAuthChange((nextUser) => {
      if (!cancelled) setUser(nextUser);
    });

    getCurrentUser()
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof AuthExpiredError) {
          setUser(undefined);
          void showToast({
            style: Toast.Style.Failure,
            title: UI.auth.expiredTitle,
            message: UI.auth.expiredToastMessage,
          });
          return;
        }
        void showToast({
          style: Toast.Style.Failure,
          title: UI.auth.checkFailedTitle,
          message: error instanceof Error ? error.message : UI.auth.tryLater,
        });
      })
      .finally(() => {
        if (!cancelled) setIsChecking(false);
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async () => {
    if (isLoggingIn || isChecking) return;

    setIsLoggingIn(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: UI.auth.waitingTitle,
      message: UI.auth.waitingMessage,
    });

    try {
      const me = await loginWith2Libra();
      setUser(me);
      toast.style = Toast.Style.Success;
      toast.title = me.username;
      toast.message = undefined;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = UI.auth.loginFailedTitle;
      toast.message = error instanceof Error ? error.message : UI.auth.tryLater;
    } finally {
      setIsLoggingIn(false);
    }
  }, [isChecking, isLoggingIn]);

  const logout = useCallback(async () => {
    try {
      await logoutFrom2Libra();
      setUser(undefined);
      await showToast({
        style: Toast.Style.Success,
        title: UI.auth.signedOutTitle,
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: UI.auth.logoutFailedTitle,
        message: error instanceof Error ? error.message : UI.auth.tryLater,
      });
    }
  }, []);

  return { user, isChecking, isLoggingIn, login, logout };
}
