import { Action, ActionPanel, Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { AppList } from "./app-list";
import { App, PRICES, SITE, absolute, categoryLabel, pageUrl, websiteUrl } from "./api";

const PRICE_COLORS = { free: Color.Green, freemium: Color.Blue, paid: Color.Orange, subscription: Color.Purple };

/** Accessories every app row starts with: its paid place and its running deal, as the site labels them. */
export function placementAccessories(app: App): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (app.placement === "featured" || (!app.placement && app.featured)) {
    accessories.push({
      tag: { value: "Featured", color: Color.Magenta },
      icon: Icon.Stars,
      tooltip: "Featured on Mac Browse",
    });
  } else if (app.placement === "listing") {
    accessories.push({
      tag: { value: "Paid listing", color: Color.SecondaryText },
      tooltip: "This app paid once for a Listing, which places it above free apps",
    });
  }
  if (app.deal)
    accessories.push({ tag: { value: app.deal, color: Color.Green }, icon: Icon.Tag, tooltip: "Deal running now" });
  return accessories;
}

/**
 * One app. `extra` adds accessories after the placement ones; `pageUrl` is the Mac Browse page the list came from,
 * offered as an action.
 */
export function AppItem({
  app,
  showCategory = true,
  extra = [],
  actions,
  pageUrl: listPage,
}: {
  app: App;
  showCategory?: boolean;
  extra?: List.Item.Accessory[];
  actions?: React.ReactNode;
  pageUrl?: string;
}) {
  const page = pageUrl(app);
  const accessories = [...placementAccessories(app), ...extra];
  if (showCategory) accessories.push({ text: categoryLabel(app.category) });
  accessories.push({ tag: { value: PRICES[app.priceType] ?? app.priceType, color: PRICE_COLORS[app.priceType] } });

  return (
    <List.Item
      id={app.id}
      title={app.name}
      subtitle={app.tagline}
      icon={app.icon ? { source: absolute(app.icon.url), mask: Image.Mask.RoundedRectangle } : Icon.AppWindow}
      keywords={[app.domain, categoryLabel(app.category)]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open on Mac Browse" url={page} />
          <Action.OpenInBrowser title="Open Website" url={websiteUrl(app)} icon={Icon.Globe} />
          {actions}
          <Action.Push
            title="Find Alternatives"
            icon={Icon.Shuffle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
            target={
              <AppList
                url={`${SITE}/api/alternatives?app=${encodeURIComponent(app.slug)}`}
                title={`${app.name} Alternatives`}
                empty={`No alternatives to ${app.name} yet`}
              />
            }
          />
          <Action.CopyToClipboard
            title="Copy Mac Browse Link"
            content={page}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy Website Link"
            content={app.url}
            shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
          />
          {listPage ? (
            <Action.OpenInBrowser
              title="Open This List on Mac Browse"
              url={listPage}
              shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
