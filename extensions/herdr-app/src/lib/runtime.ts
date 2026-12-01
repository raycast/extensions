import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { HerdrClient, type Settings } from "./client";

export function client(): HerdrClient {
  return new HerdrClient(getPreferenceValues<Settings>());
}

async function loadSnapshot() {
  return client().snapshot();
}

export function useSnapshot(poll = true) {
  const state = usePromise(loadSnapshot);
  const { revalidate, isLoading } = state;
  useEffect(() => {
    if (!poll || isLoading) return;
    const timer = setInterval(() => void revalidate(), 5_000);
    return () => clearInterval(timer);
  }, [poll, isLoading, revalidate]);
  return state;
}

export async function perform(title: string, operation: () => Promise<unknown>): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await operation();
    toast.style = Toast.Style.Success;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Herdr App action failed";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}
