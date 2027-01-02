import { Action, Icon, Keyboard } from "@raycast/api";
import { link, open } from "./links";
import { SpaceList } from "./space-list";
import { lastingTarget } from "./spaces";

export default function Command() {
  return (
    <SpaceList
      placeholder="Search Spaces by name, number or app"
      verb="Go to"
      actions={(target, space, listing) => {
        const lasting = link("space", space && listing ? lastingTarget(space, listing.spaces) : target);
        return (
          <>
            <Action
              title="Switch to Space"
              icon={Icon.ArrowRight}
              onAction={() => open(link("space", target), listing)}
            />
            <Action
              title="Send Front Window Here"
              icon={Icon.AppWindow}
              onAction={() => open(link("send", target), listing)}
            />
            <Action.CreateQuicklink
              title="Create Quicklink"
              icon={Icon.Link}
              shortcut={Keyboard.Shortcut.Common.Save}
              quicklink={{ name: `Go to ${space?.name ?? target}`, link: lasting }}
            />
            <Action.CopyToClipboard title="Copy Link" content={lasting} shortcut={Keyboard.Shortcut.Common.Copy} />
          </>
        );
      }}
    />
  );
}
