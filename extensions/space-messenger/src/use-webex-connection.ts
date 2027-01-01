import { useCallback, useEffect, useRef, useState } from "react";
import type { ConnectionPreview, Session } from "./auth";
import { errorMessage, SignInRequired } from "./webex";

type Auth = typeof import("./auth");
type PreviewView = "spaces" | "people";
type Connect = (auth: Auth, signal: AbortSignal) => Promise<Session | undefined>;

// Screens lower in the navigation stack keep their own session and must restore it after an account change.
const accountChangeListeners = new Set<() => void>();

export function useWebexConnection(previewView?: PreviewView, onAccountChange?: () => Promise<void>) {
  const [session, setSession] = useState<Session>();
  const [preview, setPreview] = useState<ConnectionPreview>();
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);
  const pending = useRef<AbortController>(null);

  const connect = useCallback(async (operation: Connect) => {
    if (pending.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setIsLoading(true);
    setError(undefined);
    setPreview(undefined);
    try {
      const auth = await import("./auth");
      signal.throwIfAborted();
      const next = await operation(auth, signal);
      if (!signal.aborted) setSession(next);
    } catch (error) {
      if (!signal.aborted) setError(errorMessage(error));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setIsLoading(false);
      }
    }
  }, []);

  const reload = useCallback(
    (view?: PreviewView) =>
      connect(async (auth, signal) => {
        try {
          return await auth.restoreSession(view, setPreview, signal);
        } catch (error) {
          if (error instanceof SignInRequired && !signal.aborted) setSession(undefined);
          throw error;
        }
      }),
    [connect],
  );

  useEffect(() => {
    void reload(previewView);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [previewView, reload]);

  const restoreAfterAccountChange = useRef<() => void>(null);
  useEffect(() => {
    const listener = () => {
      pending.current?.abort();
      pending.current = null;
      setSession(undefined);
      void reload(previewView);
    };
    restoreAfterAccountChange.current = listener;
    accountChangeListeners.add(listener);
    return () => {
      accountChangeListeners.delete(listener);
    };
  }, [previewView, reload]);

  async function accountChanged() {
    for (const listener of accountChangeListeners) {
      if (listener !== restoreAfterAccountChange.current) listener();
    }
    await onAccountChange?.();
  }

  return {
    session,
    preview,
    error,
    isLoading,
    reload: () => reload(),
    signIn: () =>
      connect(async (auth) => {
        const next = await auth.signInWithWebex();
        await accountChanged();
        return next;
      }),
    signOut: () =>
      connect(async (auth) => {
        await auth.signOutOfWebex();
        await accountChanged();
        return undefined;
      }),
    removeToken: () =>
      connect(async (auth, signal) => {
        await auth.removeDeveloperToken();
        if (onAccountChange) {
          await accountChanged();
          return;
        }
        if (!signal.aborted) setSession(undefined);
        return auth.restoreSession(undefined, undefined, signal);
      }),
    applySession: async (next: Session) => {
      setPreview(undefined);
      setSession(next);
      setError(undefined);
      await accountChanged();
    },
  };
}
