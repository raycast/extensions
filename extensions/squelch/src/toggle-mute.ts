// Copyright (c) 2026 ForIT LLC
// SPDX-License-Identifier: MIT

import { getApplications, open, showHUD } from "@raycast/api";

export default async function Command() {
  try {
    const apps = await getApplications();
    const directDownload = apps.find(
      ({ bundleId }) => bundleId === "io.forit.squelch",
    );
    const squelch =
      directDownload ??
      apps.find(({ bundleId }) => bundleId === "io.forit.squelch.mac");
    if (!squelch) {
      await showHUD("Install Squelch from squelch.forit.io first");
      return;
    }

    await open(
      directDownload ? "squelch://toggle" : "squelch-store://toggle",
      squelch.path,
    );
  } catch {
    await showHUD("Couldn’t send the mute command to Squelch");
  }
}
