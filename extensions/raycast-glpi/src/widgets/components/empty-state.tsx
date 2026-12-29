import { Widget } from "@raycast/api";
import * as React from "react";
import { WidgetFailure } from "@widgets/data";

/**
 * Empty state shown by a widget when its data can't be rendered.
 *
 * Per the Raycast widget docs, empty, signed-out and error states reuse the same
 * template: the card keeps its actions, so the user always has a way to complete
 * setup ("Open Tickets Command") or retry.
 */
export default function WidgetFailureEmptyState({ failure }: { failure: WidgetFailure }): React.ReactElement {
  switch (failure.type) {
    case "no-server":
      return (
        <Widget.EmptyState
          title="No GLPI Server Configured"
          subtitle="Open the Tickets command to configure a GLPI server."
        />
      );
    case "auth-required":
      return (
        <Widget.EmptyState
          title="Sign In Required"
          subtitle="Open the Tickets command to sign in to your GLPI server."
        />
      );
    case "error":
      return <Widget.EmptyState title="Unable to Load GLPI Data" subtitle={failure.message} />;
  }
}
