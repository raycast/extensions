import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  environment,
  getPreferenceValues,
  open,
  showInFinder,
  showToast,
} from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { existsSync } from "node:fs";
import { addToCart, cartUrl, downloadInvoices, setCartQuantity } from "./amazon";
import { findAsin, findOrderId, type CartItem, type Order } from "./parsers";
import { AmazonError } from "./safari";
import { STORES, storeById, storeFromUrl, storeUrl, type Store } from "./stores";

export const SAFARI = "com.apple.Safari";

/** Last selected store, shared by all views */
export function useStore(): [Store, (id: string) => void] {
  const [id, setId] = useCachedState<string>("store", getPreferenceValues<Preferences>().defaultStore ?? "com");
  return [storeById(id), setId];
}

export function StoreDropdown({ store, onChange }: { store: Store; onChange: (id: string) => void }) {
  return (
    <List.Dropdown tooltip="Amazon Store" value={store.id} onChange={onChange}>
      {STORES.map((s) => (
        <List.Dropdown.Item key={s.id} value={s.id} title={s.name} icon={s.flag} keywords={[`amazon.${s.id}`]} />
      ))}
    </List.Dropdown>
  );
}

export function StoreSubmenu({ store, onChange }: { store: Store; onChange: (id: string) => void }) {
  return (
    <ActionPanel.Submenu title="Switch Store…" icon={store.flag} shortcut={Keyboard.Shortcut.Common.Duplicate}>
      {STORES.map((s) => (
        <Action
          key={s.id}
          title={s.name}
          icon={s.id === store.id ? Icon.Checkmark : s.flag}
          onAction={() => onChange(s.id)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

const HELP: Record<string, { title: string; text: string }> = {
  setup: {
    title: "Set up Safari once",
    text: "Safari → Settings → Advanced: turn on “Show features for web developers”. Then, in the Developer tab: “Allow JavaScript from Apple Events”.",
  },
  automation: {
    title: "Raycast cannot control Safari",
    text: "System Settings → Privacy & Security → Automation → Raycast: turn on Safari.",
  },
  login: { title: "Sign in to Amazon", text: "Open the page in Safari, sign in, then try again." },
  blocked: { title: "Amazon security check", text: "Complete it in Safari, then try again." },
};

export function ProblemView({ error, store, onRetry }: { error: Error; store: Store; onRetry: () => void }) {
  const problem = error instanceof AmazonError ? error : undefined;
  const help = problem ? HELP[problem.kind] : undefined;
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={help?.title ?? "Something went wrong"}
      description={help?.text ?? error.message}
      actions={
        <ActionPanel>
          {problem?.kind === "automation" ? (
            <Action.Open
              title="Open System Settings"
              target="x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"
            />
          ) : (
            <Action.Open title="Open in Safari" target={problem?.url ?? storeUrl(store, "/")} application={SAFARI} />
          )}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}

export function OpenInSafari({ title = "Open in Safari", url }: { title?: string; url: string }) {
  return <Action.Open title={title} icon={Icon.Globe} target={url} application={SAFARI} />;
}

export async function showProblem(toast: Toast, title: string, error: unknown) {
  const problem = error instanceof AmazonError ? error : undefined;
  toast.style = Toast.Style.Failure;
  toast.title = title;
  toast.message = (problem && HELP[problem.kind]?.text) ?? (error instanceof Error ? error.message : "Unknown error");
  const url = problem?.url;
  if (url) toast.primaryAction = { title: "Open in Safari", onAction: () => open(url, SAFARI) };
}

export async function addToCartWithToast(store: Store, asin: string, quantity = 1): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to cart…" });
  try {
    const { cart, before } = await addToCart(store, asin, quantity);
    toast.style = Toast.Style.Success;
    toast.title = quantity > 1 ? `${quantity} Added to Cart` : "Added to Cart";
    toast.message = cart.subtotal ? `Subtotal ${cart.subtotal}` : undefined;
    // A command without a view ends right away, so toast actions would do nothing.
    if (environment.commandMode === "view") {
      const item = cart.items.find((i) => i.asin === asin);
      toast.primaryAction = { title: "Check Out in Safari", onAction: () => open(cartUrl(store), SAFARI) };
      if (item) toast.secondaryAction = { title: "Undo", onAction: (t) => undoAdd(t, store, item, before) };
    }
    return true;
  } catch (error) {
    await showProblem(toast, "Not Added to Cart", error);
    return false;
  }
}

async function undoAdd(toast: Toast, store: Store, item: CartItem, before: number) {
  toast.style = Toast.Style.Animated;
  toast.title = "Undoing…";
  toast.message = undefined;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;
  try {
    await setCartQuantity(store, item, before);
    toast.style = Toast.Style.Success;
    toast.title = before === 0 ? "Removed Again" : `Back to ${before} in Cart`;
  } catch (error) {
    await showProblem(toast, "Could Not Undo", error);
  }
}

export function AddToCartActions({ store, asin }: { store: Store; asin: string }) {
  return (
    <>
      <Action
        title="Add to Cart"
        icon={Icon.Cart}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
        onAction={() => addToCartWithToast(store, asin)}
      />
      <ActionPanel.Submenu
        title="Add Quantity to Cart…"
        icon={Icon.PlusCircle}
        shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
      >
        {[2, 3, 4, 5, 6, 8, 10].map((n) => (
          <Action key={n} title={`${n} Items`} onAction={() => addToCartWithToast(store, asin, n)} />
        ))}
      </ActionPanel.Submenu>
    </>
  );
}

type InvoiceOrder = Pick<Order, "id" | "invoiceUrls">;
type InvoiceFiles = Record<string, string[]>;

/** Remembers downloaded invoices so that they open instantly and are not saved twice. */
export function useInvoices() {
  const [saved, setSaved] = useCachedState<InvoiceFiles>("invoice-files", {});
  const filesOf = (id: string): string[] => {
    const files = saved[id] ?? [];
    return files.every((f) => existsSync(f)) ? files : [];
  };
  const download = async (store: Store, orders: InvoiceOrder[]) => {
    const loaded = await downloadWithToast(store, orders);
    setSaved((old) => ({ ...old, ...loaded }));
  };
  return { filesOf, download };
}

export function InvoiceActions({ store, order }: { store: Store; order: InvoiceOrder }) {
  const { filesOf, download } = useInvoices();
  const files = filesOf(order.id);
  const shortcut: Keyboard.Shortcut = { modifiers: ["cmd"], key: "d" };
  if (files.length === 0) {
    return (
      <Action
        title="Download Invoice"
        icon={Icon.Download}
        shortcut={shortcut}
        onAction={() => download(store, [order])}
      />
    );
  }
  return (
    <>
      <Action
        title={files.length > 1 ? `Open ${files.length} Invoices` : "Open Invoice"}
        icon={Icon.Document}
        shortcut={shortcut}
        onAction={() => Promise.all(files.map((f) => open(f)))}
      />
      <Action.CopyToClipboard title="Copy Invoice File" icon={Icon.Clipboard} content={{ file: files[0] }} />
      <Action.ShowInFinder title="Show in Finder" path={files[0]} />
      <Action title="Download Invoice Again" icon={Icon.Download} onAction={() => download(store, [order])} />
    </>
  );
}

/**
 * Reads the clipboard. Only call this from an action, never automatically: it may contain private data.
 * Returns at most the recognized number, never the text itself.
 */
export async function pickFromClipboard(): Promise<{ asin?: string; orderId?: string; store?: Store } | undefined> {
  const text = (await Clipboard.readText())?.trim() ?? "";
  const asin = findAsin(text);
  if (asin) return { asin, store: storeFromUrl(text) };
  const orderId = findOrderId(text);
  if (orderId) return { orderId };
  await showToast({
    style: Toast.Style.Failure,
    title: "Nothing Usable Copied",
    message: "The clipboard contains neither an Amazon product nor an order number.",
  });
  return undefined;
}

/** Downloads the invoices of one or more orders and reports exactly what worked. */
async function downloadWithToast(store: Store, orders: InvoiceOrder[]): Promise<InvoiceFiles> {
  const folder = getPreferenceValues<Preferences>().downloadFolder || "~/Downloads";
  const toast = await showToast({ style: Toast.Style.Animated, title: "Downloading invoice…" });
  const files: string[] = [];
  const loaded: InvoiceFiles = {};
  const missing: string[] = [];
  const failed: string[] = [];
  let lastError: unknown;
  let summaryUrl = "";
  for (const [index, order] of orders.entries()) {
    if (orders.length > 1) toast.message = `${index + 1} of ${orders.length}`;
    try {
      const saved = await downloadInvoices(store, order, folder);
      summaryUrl = saved.summaryUrl;
      if (saved.files.length > 0) {
        files.push(...saved.files);
        loaded[order.id] = saved.files;
      } else missing.push(order.id);
    } catch (error) {
      lastError = error;
      failed.push(order.id);
      // Login, setup, and security check problems affect all remaining orders too.
      if (error instanceof AmazonError && error.kind !== "other") {
        failed.push(...orders.slice(index + 1).map((o) => o.id));
        break;
      }
    }
  }

  const first = files[0];
  const reveal = first ? { title: "Show in Finder", onAction: () => showInFinder(first) } : undefined;
  if (failed.length > 0) {
    const title = orders.length > 1 ? `${failed.length} Orders Failed` : "Invoice Not Downloaded";
    await showProblem(toast, title, lastError);
    if (files.length > 0) toast.message = `Downloaded PDFs: ${files.length}. ${toast.message ?? ""}`;
    toast.secondaryAction = reveal;
  } else if (files.length === 0) {
    toast.style = Toast.Style.Failure;
    toast.title = "No PDF Invoice Available";
    toast.message = "Amazon offers no PDF for this order. You can print the order summary in Safari.";
    if (orders.length === 1) {
      toast.primaryAction = { title: "Open Summary", onAction: () => open(summaryUrl, SAFARI) };
    }
  } else {
    toast.style = Toast.Style.Success;
    toast.title = files.length === 1 ? "Invoice Saved" : `${files.length} PDFs Saved`;
    toast.message = missing.length > 0 ? `${missing.length} orders without a PDF invoice` : undefined;
    toast.primaryAction = reveal;
    if (files.length === 1) {
      toast.primaryAction = { title: "Open", onAction: () => open(files[0]) };
      toast.secondaryAction = reveal;
    }
  }
  return loaded;
}

/** For login, setup, and security check problems, show the solution instead of cached data. */
export function isBlocking(error: Error | undefined): boolean {
  return error instanceof AmazonError && error.kind !== "other";
}

/** Tells the user when only cached data is visible because the refresh failed. */
export async function reportStale(error: Error) {
  if (isBlocking(error)) return;
  await showToast({ style: Toast.Style.Failure, title: "Not Updated", message: error.message });
}
