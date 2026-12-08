import { useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  type LaunchProps,
  openExtensionPreferences,
} from "@raycast/api";
import { ImportCookiesFromClipboardAction } from "./components/ImportCookiesFromClipboardAction";
import { ProductDetailView } from "./components/ProductDetailView";
import { ProductQuestionsView, ProductReviewsView } from "./components/ProductSubViews";
import { SessionCookiesForm } from "./components/SessionCookiesForm";
import { getRecentProducts } from "./lib/async";
import { formatDateShort, formatRub, modShortcut } from "./lib/format";
import { buildProductUrl, isAllowedImageUrl, tryExtractNmId } from "./lib/urls";
import type { RecentProductEntry } from "./types/wildberries";

export default function InspectProductCommand(props: LaunchProps<{ arguments: Arguments.InspectProduct }>) {
  const initialQuery = (props.arguments?.query ?? props.fallbackText ?? "").trim();
  const initialNmId = useMemo(() => tryExtractNmId(initialQuery), [initialQuery]);

  const [directTarget, setDirectTarget] = useState<string | number | null>(initialNmId !== null ? initialNmId : null);
  const [searchText, setSearchText] = useState(initialNmId !== null ? "" : initialQuery);
  const [recentProducts, setRecentProducts] = useState<RecentProductEntry[]>(() => getRecentProducts());

  const parsedInputNmId = useMemo(() => tryExtractNmId(searchText), [searchText]);

  const filteredRecent = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return recentProducts;
    return recentProducts.filter(
      (item) =>
        String(item.nmId).includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.brand?.toLowerCase().includes(q) ?? false),
    );
  }, [recentProducts, searchText]);

  function refreshRecents() {
    setRecentProducts(getRecentProducts());
  }

  // When launched with a valid URL or article ID argument / fallbackText, show Detail directly at root (isRoot omits navigationTitle)
  if (directTarget !== null) {
    return (
      <ProductDetailView
        nmIdOrUrl={directTarget}
        isRoot
        onInspectAnother={() => {
          setDirectTarget(null);
          refreshRecents();
        }}
      />
    );
  }

  const trimmed = searchText.trim();
  const invalidInput = trimmed.length > 0 && parsedInputNmId === null && filteredRecent.length === 0;

  return (
    <List
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Paste a Wildberries product URL or numeric article ID (e.g. 146972802)..."
    >
      {parsedInputNmId !== null ? (
        <List.Section title="Product Lookup">
          <List.Item
            key={`lookup-${parsedInputNmId}`}
            icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Purple }}
            title={`Inspect Article ${parsedInputNmId}`}
            subtitle={buildProductUrl(parsedInputNmId)}
            accessories={[{ tag: { value: "Ready", color: Color.Green } }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Inspect Product Details"
                  icon={Icon.Eye}
                  target={<ProductDetailView nmIdOrUrl={parsedInputNmId} />}
                />
                <Action.OpenInBrowser title="Open on Wildberries" url={buildProductUrl(parsedInputNmId)} />
                <Action.Push
                  title="View Reviews"
                  icon={Icon.Message}
                  shortcut={modShortcut(["shift"], "v")}
                  target={<ProductReviewsView nmId={parsedInputNmId} />}
                />
                <Action.Push
                  title="View Questions"
                  icon={Icon.QuestionMarkCircle}
                  shortcut={modShortcut(["shift"], "q")}
                  target={<ProductQuestionsView nmId={parsedInputNmId} />}
                />
                <Action.CopyToClipboard
                  title="Copy Product URL"
                  content={buildProductUrl(parsedInputNmId)}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <ActionPanel.Section title="Session & Settings">
                  <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} />
                  <Action.Push title="Update Session Cookies" icon={Icon.Key} target={<SessionCookiesForm />} />
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {filteredRecent.length > 0 ? (
        <List.Section title="Recently Inspected" subtitle={`${filteredRecent.length} products`}>
          {filteredRecent.map((item, idx) => {
            const accessories: List.Item.Accessory[] = [];
            if (item.walletPrice !== undefined) {
              accessories.push({ tag: { value: formatRub(item.walletPrice), color: Color.Purple } });
            } else if (item.regularPrice !== undefined) {
              accessories.push({ tag: { value: formatRub(item.regularPrice), color: Color.PrimaryText } });
            }
            if (item.rating !== undefined) {
              accessories.push({ text: `${item.rating.toFixed(1)}★` });
            }
            const dateText = formatDateShort(item.inspectedAt);
            if (dateText) accessories.push({ text: dateText });

            return (
              <List.Item
                key={`recent-${item.nmId}-${idx}`}
                icon={item.imageUrl && isAllowedImageUrl(item.imageUrl) ? { source: item.imageUrl } : Icon.Box}
                title={item.title}
                subtitle={item.brand ? `${item.brand} · #${item.nmId}` : `#${item.nmId}`}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Inspect Product Details"
                      icon={Icon.Eye}
                      target={<ProductDetailView nmIdOrUrl={item.nmId} initialTitle={item.title} />}
                    />
                    <Action.OpenInBrowser title="Open on Wildberries" url={item.url} />
                    <Action.Push
                      title="View Reviews"
                      icon={Icon.Message}
                      shortcut={modShortcut(["shift"], "v")}
                      target={<ProductReviewsView nmId={item.nmId} productTitle={item.title} />}
                    />
                    <Action.Push
                      title="View Questions"
                      icon={Icon.QuestionMarkCircle}
                      shortcut={modShortcut(["shift"], "q")}
                      target={<ProductQuestionsView nmId={item.nmId} productTitle={item.title} />}
                    />
                    <Action.CopyToClipboard
                      title="Copy Product URL"
                      content={item.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action.CopyToClipboard
                      title="Copy Article ID"
                      content={String(item.nmId)}
                      shortcut={modShortcut(["shift"], "i")}
                    />
                    <ActionPanel.Section title="Session & Settings">
                      <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} />
                      <Action.Push title="Update Session Cookies" icon={Icon.Key} target={<SessionCookiesForm />} />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}

      {parsedInputNmId === null && filteredRecent.length === 0 ? (
        <List.EmptyView
          icon={invalidInput ? Icon.ExclamationMark : Icon.Box}
          title={invalidInput ? "Enter a Valid Wildberries URL or Article ID" : "Inspect Any Wildberries Product"}
          description={
            invalidInput
              ? `Could not extract a numeric article ID from "${trimmed}". Paste a wildberries.ru/catalog/<id>/detail.aspx link or an article number (4–12 digits).`
              : "Paste a wildberries.ru product link or numeric article ID above to inspect specifications, price history, sizes, seller info, reviews, and Q&A. Public CDN card specs work even without session cookies."
          }
          actions={
            <ActionPanel>
              <Action.Push title="Update Session Cookies" icon={Icon.Key} target={<SessionCookiesForm />} />
              <Action.OpenInBrowser title="Open Wildberries in Browser" url="https://www.wildberries.ru/" />
              <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
