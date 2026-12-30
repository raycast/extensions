import { Action, Icon } from "@raycast/api";
import { link, open } from "./links";
import { SpaceList } from "./space-list";

export default function Command() {
  return (
    <SpaceList
      placeholder="Send the front window to…"
      verb="Send the front window to"
      actions={(target, _space, listing) => (
        <>
          <Action title="Send Window" icon={Icon.AppWindow} onAction={() => open(link("send", target), listing)} />
          <Action
            title="Send Window and Go with It"
            icon={Icon.ArrowRight}
            onAction={() => open(link("send", target, "?follow=yes"), listing)}
          />
          <Action
            title="Send Window and Stay Here"
            icon={Icon.Pin}
            shortcut={{ modifiers: ["opt"], key: "return" }}
            onAction={() => open(link("send", target, "?follow=no"), listing)}
          />
        </>
      )}
    />
  );
}
