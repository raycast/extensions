import { Icon, launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { TransientError } from "./api";
import { request } from "./client";
import type { Connection } from "./metrics";

export function useConnection(refreshMs?: number) {
  const connection = usePromise(() => request<Connection>("/connection/"), [], { onError: () => undefined });
  const { isLoading, error, revalidate } = connection;
  const failures = useRef(0);
  useEffect(() => {
    if (!refreshMs || isLoading) return;
    if (error && !(error instanceof TransientError)) return;
    if (!error) failures.current = 0;
    const delay = Math.min(60_000, refreshMs * 2 ** failures.current);
    const timer = setTimeout(() => {
      if (error) failures.current = Math.min(4, failures.current + 1);
      void revalidate();
    }, delay);
    return () => clearTimeout(timer);
  }, [refreshMs, error, isLoading, revalidate]);
  return connection;
}

export async function launch(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: "Impossible d’ouvrir la commande",
      message: "Vérifiez que la commande est activée dans les réglages de Raycast.",
    });
  }
}

export const commands = [
  { title: "Appareils connectés", name: "devices", icon: Icon.Network },
  { title: "Wi-Fi", name: "wifi", icon: Icon.Wifi },
  { title: "Téléchargements", name: "downloads", icon: Icon.Download },
  { title: "Associer la Freebox", name: "authorize-freebox", icon: Icon.Key },
  { title: "Redémarrer la Freebox", name: "reboot", icon: Icon.Power },
];
