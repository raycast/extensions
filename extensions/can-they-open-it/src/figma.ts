import type { CheckResult } from "./links.ts";

export async function checkFigmaFile(
  id: string,
  token: string,
  signal: AbortSignal,
): Promise<Omit<CheckResult, "link">> {
  const response = await fetch(`https://api.figma.com/v1/files/${id}/meta`, {
    headers: { "X-Figma-Token": token, Accept: "application/json" },
    credentials: "omit",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) {
      return {
        status: "unknown",
        detail:
          "Figma couldn’t open this file with your token. Check that the token can read file settings and that you can open the file.",
        setup: "Figma",
      };
    }
    if (response.status === 404) {
      return {
        status: "unknown",
        detail: "Figma couldn’t find this file. It may be gone or your account may need access.",
      };
    }
    return {
      status: "unknown",
      detail:
        response.status === 429
          ? "Figma asked us to slow down. Try again in a moment."
          : "Figma couldn’t check this link.",
    };
  }
  const result = (await response.json()) as { file?: { link_access?: unknown } } | null;
  const access = result?.file?.link_access;
  if (access === "view" || access === "edit") {
    return {
      status: "open",
      source: "sharing",
      detail: "Figma is set to anyone with the link. A visitor may still need to sign in or enter a password.",
    };
  }
  if (access === "org_view" || access === "org_edit") {
    return {
      status: "access",
      source: "sharing",
      detail: "Figma limits this link to people in your organization.",
    };
  }
  return { status: "unknown", detail: "We couldn’t tell from Figma’s settings whether this link is public." };
}
