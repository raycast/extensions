import { getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { connect } from "./client";

const preferences = getPreferenceValues<Preferences>();

export const weekboardUrl = preferences.url.trim();
export const api = connect(preferences);

export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const showError = (title: string, e: unknown) => showFailureToast(e, { title });
