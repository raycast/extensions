import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { connect } from "./client";

const preferences = getPreferenceValues<{ readonly url: string; readonly token: string }>();

export const weekboardUrl = preferences.url.trim();
export const api = connect(preferences);

export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const showError = (title: string, e: unknown) =>
  showToast({ style: Toast.Style.Failure, title, message: e instanceof Error ? e.message : undefined });
