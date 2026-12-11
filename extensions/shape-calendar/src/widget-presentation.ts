export function widgetNotice(state: {
  signedOut: boolean;
  error?: unknown;
  isLoading: boolean;
}) {
  if (state.signedOut) return "Sign in to Shape Calendar";
  if (state.error) return "Couldn't refresh · Cached data when available";
  if (state.isLoading) return "Refreshing…";
  return undefined;
}
