import { usePromise, showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { withDataLock } from "./storage";

function load() {
  return withDataLock(({ loadClocky }) => loadClocky());
}

export function useClocky() {
  const { data, error, revalidate } = usePromise(load, [], {
    failureToastOptions: { title: "Could not load Clocky data" },
  });
  useEffect(() => {
    const timer = setInterval(revalidate, 15000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const refresh = async () => {
    await revalidate();
  };
  return { data, refresh, error: error?.message };
}

export function useNow() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// A rejected write must leave the form open, including when another command held the lock too long.
export async function saveEdit(operation: Parameters<typeof withDataLock<boolean | undefined>>[0]) {
  try {
    return (await withDataLock(operation)) === true;
  } catch (error) {
    await showFailureToast(error, { title: "Could not save Clocky changes" });
    return false;
  }
}
