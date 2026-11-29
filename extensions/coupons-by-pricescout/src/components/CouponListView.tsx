import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  List,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getPreferredLanguage, searchCoupons, sendCouponFeedback } from "../lib/api";
import {
  formatConditions,
  formatDate,
  formatDiscount,
  formatRelativeTime,
  formatRestriction,
  formatSourceLabel,
  getFaviconUrl,
  getPricescoutWebUrl,
} from "../lib/domain";
import { getPinnedShops, recordRecentShop, togglePinnedShop } from "../lib/storage";
import { Coupon, Preferences, SearchCouponsResponse } from "../lib/types";
import { ReportCouponForm } from "./ReportCouponForm";

type CouponFilter = "all" | "verified" | "percent" | "amount" | "shipping";

interface CouponListViewProps {
  domain: string;
  initialStoreName?: string;
  sourceHint?: string;
  onChangeDomain?: () => void;
}

function getDiscountColor(coupon: Coupon, isLow: boolean): Color {
  if (isLow) return Color.SecondaryText;
  switch (coupon.discountType) {
    case "percent":
      return Color.Green;
    case "amount":
      return Color.Blue;
    case "shipping":
      return Color.Purple;
    case "gift":
      return Color.Magenta;
    default:
      return Color.Orange;
  }
}

function getCouponIcon(coupon: Coupon, isBest: boolean, isLow: boolean): Image.ImageLike {
  if (isLow) {
    return { source: Icon.ExclamationMark, tintColor: Color.SecondaryText };
  }
  if (isBest) {
    return { source: Icon.Star, tintColor: Color.Yellow };
  }
  if (coupon.testedOk) {
    return { source: Icon.Bolt, tintColor: Color.Green };
  }
  if (coupon.verified || (coupon.feedback && coupon.feedback.success > coupon.feedback.fail)) {
    return { source: Icon.CheckCircle, tintColor: Color.Green };
  }
  return { source: Icon.Tag, tintColor: Color.Orange };
}

function getStatusBadge(coupon: Coupon, isLow: boolean): { text: string; color: Color } | null {
  if (coupon.testedOk) {
    return { text: "Auto-Tested", color: Color.Green };
  }
  if (coupon.verified || (coupon.feedback && coupon.feedback.success > coupon.feedback.fail)) {
    return { text: "Verified", color: Color.Green };
  }
  if (isLow) {
    return { text: "Unverified", color: Color.SecondaryText };
  }
  return null;
}

function buildDetailMarkdown(coupon: Coupon, storeName: string, locale: string, isBest: boolean): string {
  const discount = formatDiscount(coupon, locale);
  const lines: string[] = [];

  lines.push(`# \`${coupon.code}\``);
  lines.push("");
  lines.push(`**${discount.label}** · ${storeName}${isBest ? " · ★ Top Pick" : ""}`);

  if (coupon.title) {
    lines.push("");
    lines.push(coupon.title);
  }

  return lines.join("\n");
}

function matchesFilter(coupon: Coupon, filter: CouponFilter, isLow: boolean): boolean {
  switch (filter) {
    case "verified":
      return !isLow && (coupon.testedOk || coupon.verified || coupon.pinned);
    case "percent":
      return coupon.discountType === "percent";
    case "amount":
      return coupon.discountType === "amount";
    case "shipping":
      return coupon.discountType === "shipping";
    default:
      return true;
  }
}

export function CouponListView({ domain, initialStoreName, sourceHint, onChangeDomain }: CouponListViewProps) {
  const prefs = getPreferenceValues<Preferences>();
  const locale = getPreferredLanguage();
  const defaultAction = prefs.defaultAction || "copy";

  const [data, setData] = useState<SearchCouponsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CouponFilter>("all");
  const [showDetail, setShowDetail] = useState<boolean>(prefs.showDetailByDefault !== false);
  const [isPinned, setIsPinned] = useState(false);
  const [votedCodes, setVotedCodes] = useState<Record<string, boolean>>({});

  const loadCoupons = useCallback(
    async (fresh = false) => {
      const controller = new AbortController();
      setIsLoading(true);
      setError(null);
      try {
        const res = await searchCoupons(domain, { lang: locale, fresh, signal: controller.signal });
        setData(res);
        await recordRecentShop({
          domain: res.domain,
          name: res.store?.name || res.domain,
          logo: res.store?.logo,
          couponCount: res.coupons.length,
        });
        if (fresh) {
          await showToast({
            style: Toast.Style.Success,
            title: "Refreshed",
            message: `${res.coupons.length} coupons for ${res.store?.name || res.domain}`,
          });
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Could not load coupons.";
        setError(msg);
        await showToast({ style: Toast.Style.Failure, title: "Failed to Load Coupons", message: msg });
      } finally {
        setIsLoading(false);
      }
      return () => controller.abort();
    },
    [domain, locale],
  );

  useEffect(() => {
    loadCoupons(false);
  }, [loadCoupons]);

  useEffect(() => {
    getPinnedShops().then((list) => {
      setIsPinned(list.some((item) => item.domain === domain));
    });
  }, [domain]);

  const storeName = data?.store?.name || initialStoreName || domain;
  const activeCoupons = useMemo(
    () => (data?.coupons || []).filter((c) => matchesFilter(c, filter, false)),
    [data, filter],
  );
  const lowQualityCoupons = useMemo(
    () => (filter === "verified" ? [] : (data?.lowQuality || []).filter((c) => matchesFilter(c, filter, true))),
    [data, filter],
  );

  const hasBestPick = activeCoupons.length > 0 && (activeCoupons[0].pinned || activeCoupons[0].score >= 60);
  const bestCoupon = hasBestPick ? activeCoupons[0] : null;
  const regularCoupons = hasBestPick ? activeCoupons.slice(1) : activeCoupons;

  async function handleCopyCode(code: string) {
    await Clipboard.copy(code);
    await showHUD(`Copied ${code}`);
  }

  async function handlePasteCode(code: string) {
    await Clipboard.paste(code);
    await showHUD(`Pasted ${code}`);
  }

  async function handleFeedback(code: string, worked: boolean) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Sending Feedback…",
    });
    try {
      await sendCouponFeedback({ domain, code, worked, lang: locale });
      setVotedCodes((prev) => ({ ...prev, [code]: worked }));
      toast.style = Toast.Style.Success;
      toast.title = worked ? "Marked as Working" : "Marked as Not Working";
      toast.message = `Thanks for your feedback on ${code}`;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Feedback Failed";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    }
  }

  async function handleTogglePin() {
    const res = await togglePinnedShop({
      domain,
      name: storeName,
      logo: data?.store?.logo,
      couponCount: data?.coupons.length,
    });
    setIsPinned(res.pinned);
    await showToast({
      style: Toast.Style.Success,
      title: res.pinned ? `Pinned ${storeName}` : `Unpinned ${storeName}`,
    });
  }

  function renderCouponItem(coupon: Coupon, isBest: boolean, isLow: boolean) {
    const discount = formatDiscount(coupon, locale);
    const status = getStatusBadge(coupon, isLow);
    const discountColor = getDiscountColor(coupon, isLow);
    const restrictionText = formatRestriction(coupon.restriction);
    const conditionsText = formatConditions(coupon.conditions);
    const voted = votedCodes[coupon.code];

    const accessories: List.Item.Accessory[] = [];
    if (voted !== undefined) {
      accessories.push({
        icon: { source: voted ? Icon.ThumbsUp : Icon.ThumbsDown, tintColor: voted ? Color.Green : Color.Red },
        tooltip: voted ? "You voted: Worked" : "You voted: Did not work",
      });
    }
    if (!showDetail && status) {
      accessories.push({ tag: { value: status.text, color: status.color } });
    }
    accessories.push({ tag: { value: discount.shortLabel, color: discountColor } });

    const keywords = [
      coupon.code,
      coupon.title,
      discount.label,
      discount.shortLabel,
      restrictionText || "",
      conditionsText || "",
    ].filter(Boolean);

    const copyAction = <Action title="Copy Code" icon={Icon.Clipboard} onAction={() => handleCopyCode(coupon.code)} />;
    const pasteAction = (
      <Action title="Paste Code" icon={Icon.TextInput} onAction={() => handlePasteCode(coupon.code)} />
    );

    return (
      <List.Item
        key={`${isLow ? "low-" : ""}${coupon.code}`}
        icon={getCouponIcon(coupon, isBest, isLow)}
        title={coupon.code}
        subtitle={showDetail ? undefined : coupon.title || discount.label}
        keywords={keywords}
        accessories={accessories}
        detail={
          <List.Item.Detail
            markdown={buildDetailMarkdown(coupon, storeName, locale, isBest)}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="Code" text={coupon.code} icon={Icon.Clipboard} />
                <List.Item.Detail.Metadata.TagList title="Discount">
                  <List.Item.Detail.Metadata.TagList.Item text={discount.label} color={discountColor} />
                </List.Item.Detail.Metadata.TagList>
                {(status || isBest || coupon.exclusive) && (
                  <List.Item.Detail.Metadata.TagList title="Status">
                    {isBest && <List.Item.Detail.Metadata.TagList.Item text="Top Pick" color={Color.Yellow} />}
                    {status && <List.Item.Detail.Metadata.TagList.Item text={status.text} color={status.color} />}
                    {coupon.exclusive && (
                      <List.Item.Detail.Metadata.TagList.Item text="Exclusive" color={Color.Purple} />
                    )}
                  </List.Item.Detail.Metadata.TagList>
                )}
                <List.Item.Detail.Metadata.Separator />
                {coupon.testedOk && coupon.savingPct != null && (
                  <List.Item.Detail.Metadata.Label
                    title="Measured Savings"
                    text={`Avg. ${Math.round(coupon.savingPct)}%`}
                    icon={{ source: Icon.Bolt, tintColor: Color.Green }}
                  />
                )}
                {coupon.successRate != null && coupon.successRate >= 0.05 && (
                  <List.Item.Detail.Metadata.Label
                    title="Success Rate"
                    text={`${Math.round(coupon.successRate * 100)}%`}
                  />
                )}
                {coupon.feedback && coupon.feedback.success + coupon.feedback.fail > 0 && (
                  <List.Item.Detail.Metadata.Label
                    title="Community Feedback"
                    text={`${coupon.feedback.success} 👍  ·  ${coupon.feedback.fail} 👎`}
                  />
                )}
                {coupon.lastWorkedAt && (
                  <List.Item.Detail.Metadata.Label
                    title="Last Worked"
                    text={formatRelativeTime(coupon.lastWorkedAt, locale)}
                  />
                )}
                {coupon.usedToday != null && coupon.usedToday > 0 && (
                  <List.Item.Detail.Metadata.Label title="Used Today" text={`${coupon.usedToday}×`} />
                )}
                {restrictionText && <List.Item.Detail.Metadata.Label title="Validity" text={restrictionText} />}
                {conditionsText && <List.Item.Detail.Metadata.Label title="Conditions" text={conditionsText} />}
                {coupon.expiresAt && (
                  <List.Item.Detail.Metadata.Label
                    title="Expires"
                    text={formatDate(coupon.expiresAt, locale)}
                    icon={Icon.Calendar}
                  />
                )}
                <List.Item.Detail.Metadata.Label title="Source" text={formatSourceLabel(coupon.sources)} />
                <List.Item.Detail.Metadata.Link title="Store" target={`https://${domain}`} text={domain} />
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Apply Coupon">
              {defaultAction === "paste" ? pasteAction : copyAction}
              {defaultAction === "paste" ? copyAction : pasteAction}
            </ActionPanel.Section>
            <ActionPanel.Section title="Feedback">
              <Action
                title="Mark as Working 👍"
                icon={{ source: Icon.ThumbsUp, tintColor: Color.Green }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
                onAction={() => handleFeedback(coupon.code, true)}
              />
              <Action
                title="Mark as Not Working 👎"
                icon={{ source: Icon.ThumbsDown, tintColor: Color.Red }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                onAction={() => handleFeedback(coupon.code, false)}
              />
            </ActionPanel.Section>
            <ActionPanel.Section title="Store & View">
              <Action.OpenInBrowser
                title="Open Store in Browser"
                url={`https://${domain}`}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <Action.OpenInBrowser
                title="Open on Pricescout"
                url={getPricescoutWebUrl(domain)}
                icon={Icon.Globe}
                shortcut={Keyboard.Shortcut.Common.OpenWith}
              />
              <Action
                title={showDetail ? "Hide Detail View" : "Show Detail View"}
                icon={Icon.Sidebar}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
                onAction={() => setShowDetail((v) => !v)}
              />
              <Action
                title={isPinned ? "Unpin Store" : "Pin Store"}
                icon={isPinned ? Icon.PinDisabled : Icon.Pin}
                shortcut={Keyboard.Shortcut.Common.Pin}
                onAction={handleTogglePin}
              />
              <Action
                title="Refresh Coupons"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => loadCoupons(true)}
              />
              <Action.Push
                title="Submit New Coupon"
                icon={Icon.PlusCircle}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<ReportCouponForm initialDomain={domain} onSuccess={() => loadCoupons(true)} />}
              />
              {onChangeDomain && (
                <Action
                  title="Search Another Domain"
                  icon={Icon.MagnifyingGlass}
                  shortcut={{ modifiers: ["cmd"], key: "l" }}
                  onAction={onChangeDomain}
                />
              )}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const totalShown = activeCoupons.length + lowQualityCoupons.length;
  const navSubtitle = sourceHint
    ? `${domain} · ${sourceHint}`
    : data?.store?.successRate24h
      ? `${domain} · ${Math.round(data.store.successRate24h)}% success rate`
      : domain;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && totalShown > 0}
      navigationTitle={`${storeName} – Coupons`}
      searchBarPlaceholder={`Filter coupons for ${storeName}…`}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Coupons" value={filter} onChange={(value) => setFilter(value as CouponFilter)}>
          <List.Dropdown.Item title="All Coupons" value="all" icon={Icon.Tag} />
          <List.Dropdown.Item title="Verified & Tested" value="verified" icon={Icon.CheckCircle} />
          <List.Dropdown.Item title="Percentage Off (%)" value="percent" icon={Icon.Receipt} />
          <List.Dropdown.Item title="Amount Off ($ / €)" value="amount" icon={Icon.BankNote} />
          <List.Dropdown.Item title="Free Shipping" value="shipping" icon={Icon.Box} />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Coupons"
          description={error}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => loadCoupons(false)} />
              <Action.OpenInBrowser title="Open on Pricescout" url={getPricescoutWebUrl(domain)} />
              {onChangeDomain && (
                <Action title="Search Another Domain" icon={Icon.MagnifyingGlass} onAction={onChangeDomain} />
              )}
            </ActionPanel>
          }
        />
      ) : !isLoading && totalShown === 0 ? (
        <List.EmptyView
          icon={{ source: data?.store?.logo || getFaviconUrl(domain), fallback: Icon.Tag }}
          title={filter !== "all" ? "No Coupons Match This Filter" : `No Coupons Found for ${storeName}`}
          description={
            filter !== "all"
              ? "Select a different filter in the top right."
              : "Know a working code? Share it with the Pricescout Community."
          }
          actions={
            <ActionPanel>
              {filter !== "all" && (
                <Action title="Show All Coupons" icon={Icon.Tag} onAction={() => setFilter("all")} />
              )}
              <Action.Push
                title="Submit New Coupon"
                icon={Icon.PlusCircle}
                target={<ReportCouponForm initialDomain={domain} onSuccess={() => loadCoupons(true)} />}
              />
              <Action
                title="Refresh Coupons"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => loadCoupons(true)}
              />
              <Action.OpenInBrowser title="Search on Pricescout" url={getPricescoutWebUrl(domain)} />
              <Action.OpenInBrowser title="Open Store in Browser" url={`https://${domain}`} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {bestCoupon && (
            <List.Section title="Top Pick" subtitle={navSubtitle}>
              {renderCouponItem(bestCoupon, true, false)}
            </List.Section>
          )}
          {regularCoupons.length > 0 && (
            <List.Section
              title={bestCoupon ? "More Active Coupons" : "Active Coupons"}
              subtitle={!bestCoupon ? navSubtitle : `${regularCoupons.length}`}
            >
              {regularCoupons.map((coupon) => renderCouponItem(coupon, false, false))}
            </List.Section>
          )}
          {lowQualityCoupons.length > 0 && (
            <List.Section title="Unverified Codes" subtitle={`${lowQualityCoupons.length}`}>
              {lowQualityCoupons.map((coupon) => renderCouponItem(coupon, false, true))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
