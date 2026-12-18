import { Icon, launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { request } from "./client";
import type { Connection } from "./metrics";

export function useConnection(refreshMs?: number) {
  const connection = usePromise(() => request<Connection>("/connection/"), [], { onError: () => undefined });
  const { isLoading, error, revalidate } = connection;
  useEffect(() => {
    if (!refreshMs || error || isLoading) return;
    const timer = setTimeout(() => void revalidate(), refreshMs);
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
