import { useScopedPush } from "@src/hooks/use-scoped-push";
import { Form, ActionPanel, Action, showToast, Toast, Clipboard, open, Icon, List, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import type Stripe from "stripe";
import { withProfileContext, ListContainer, ProfileSwitcherActions } from "@src/components";
import { ReadOnlyEmptyView, ReadOnlyForm, useConfirmMutation } from "@src/components/mutations";
import { isSameScope, useProfileContext, useStripeClient, useStripeDashboard, useStripeScope } from "@src/hooks";
import type { StripeScope } from "@src/hooks/use-stripe-scope";
import { formatAmount } from "@src/lib/money";
import { createIdempotencyKey } from "@src/lib/idempotency";
import { buildNavigationTitle } from "@src/lib/account-switch";
import { formatBillingInterval } from "@src/lib/subscriptions";
import { handleMutationError, handleStripeError, parseStripeError } from "@src/utils/error-handling";

/** "$12.50 / month", "$75.00 every 3 months", "¥1,000" or "Custom amount" for prices without a unit amount. */
const formatPrice = (price: Stripe.Price): string => {
  const recurring = price.recurring;
  const interval = recurring?.interval ? ` ${formatBillingInterval(recurring.interval, recurring.interval_count)}` : "";
  const amount = price.unit_amount == null ? "Custom amount" : formatAmount(price.unit_amount, price.currency);
  return `${amount}${interval}`;
};

/** Pages of 100 active prices read per load: enough for most catalogs, bounded so a huge one stays fast. */
const MAX_PRICE_PAGES = 3;
/** Prices offered per product, newest first (the first is "the default" in the list). */
const MAX_PRICES_PER_PRODUCT = 10;

/** Active prices grouped under their active products, in the order Stripe listed them (newest first). */
const groupPricesByProduct = (prices: Stripe.Price[]): { product: Stripe.Product; prices: Stripe.Price[] }[] => {
  const byProduct = new Map<string, { product: Stripe.Product; prices: Stripe.Price[] }>();
  for (const price of prices) {
    const product = price.product;
    if (typeof product === "string" || ("deleted" in product && product.deleted) || !product.active) continue;
    const entry = byProduct.get(product.id) ?? { product: product as Stripe.Product, prices: [] };
    if (entry.prices.length < MAX_PRICES_PER_PRODUCT) entry.prices.push(price);
    byProduct.set(product.id, entry);
  }
  return [...byProduct.values()];
};

/**
 * Form values for creating a payment link.
 */
interface PaymentLinkFormValues {
  quantity?: string;
  allowPromotionCodes: boolean;
  afterCompletionType: "redirect" | "hosted_confirmation";
  redirectUrl?: string;
  customMessage?: string;
}

/**
 * CreatePaymentLinkForm - Form for creating a Stripe payment link.
 *
 * Features:
 * - Configure quantity and promotion codes
 * - Choose after-completion behavior (redirect URL or hosted confirmation)
 * - Custom message on confirmation page
 * - Automatically copies payment link URL to clipboard
 * - Option to open link in browser after creation
 *
 * Payment links are shareable URLs that customers can use to complete checkout.
 */
export function CreatePaymentLinkForm({
  product,
  price,
  scope: loadedScope,
}: {
  product: Stripe.Product;
  price: Stripe.Price;
  /** Scope the product and price were loaded from. Creating is refused if the active scope differs. */
  scope: StripeScope;
}) {
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const scope = useStripeScope();
  const { pop } = useNavigation();
  const stripe = useStripeClient();
  const confirmMutation = useConfirmMutation();
  const [isLoading, setIsLoading] = useState(false);
  const inFlight = useRef(false);
  const [afterCompletionType, setAfterCompletionType] = useState<"redirect" | "hosted_confirmation">(
    "hosted_confirmation",
  );

  const handleSubmit = async (values: PaymentLinkFormValues) => {
    if (!stripe || inFlight.current) {
      if (!stripe) {
        await showToast({
          style: Toast.Style.Failure,
          title: "API Key Missing",
          message: `Add a ${activeEnvironment} key in Manage Stripe Accounts.`,
        });
      }
      return;
    }

    if (isReadOnly) return; // confirmMutation refuses too; the form is replaced below anyway

    if (!isSameScope(loadedScope, scope)) {
      await showFailureToast("The account or environment changed. Pick the product again.", {
        title: "Product From Another Account",
      });
      return;
    }

    const quantityText = values.quantity?.trim() ?? "";
    const quantity = quantityText ? Number(quantityText) : 1;
    if (!/^\d*$/.test(quantityText) || !Number.isSafeInteger(quantity) || quantity < 1) {
      await showFailureToast("Quantity must be a whole number of at least 1", { title: "Invalid Quantity" });
      return;
    }
    if (values.afterCompletionType === "redirect" && !values.redirectUrl?.trim()) {
      await showFailureToast("Enter the URL to redirect to after payment", { title: "Missing Redirect URL" });
      return;
    }

    const params: Stripe.PaymentLinkCreateParams = {
      line_items: [{ price: price.id, quantity }],
      allow_promotion_codes: values.allowPromotionCodes,
      after_completion:
        values.afterCompletionType === "redirect" && values.redirectUrl
          ? { type: "redirect", redirect: { url: values.redirectUrl.trim() } }
          : {
              type: "hosted_confirmation",
              hosted_confirmation: values.customMessage ? { custom_message: values.customMessage } : undefined,
            },
    };

    const total = price.unit_amount == null ? null : formatAmount(price.unit_amount * quantity, price.currency);
    const confirmed = await confirmMutation({
      title: "Create Payment Link?",
      details: [
        `Product: ${product.name}`,
        `Price: ${formatPrice(price)}${quantity > 1 ? ` × ${quantity}${total ? ` = ${total}` : ""}` : ""}`,
      ],
      primaryActionTitle: "Create Payment Link",
      icon: Icon.Link,
      liveWarning: "Live mode: anyone with the link can pay real money.",
    });
    if (!confirmed) return;

    inFlight.current = true;
    setIsLoading(true);
    const idempotencyKey = createIdempotencyKey("payment-link");
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating payment link…" });

    try {
      const paymentLink = await stripe.paymentLinks.create(params, { idempotencyKey });
      await Clipboard.copy(paymentLink.url);

      toast.style = Toast.Style.Success;
      toast.title = "Payment link created";
      toast.message = "URL copied to clipboard";
      toast.primaryAction = { title: "Open Link", onAction: () => open(paymentLink.url) };
      // Leave the form so a second submit cannot create a second link without the user starting over.
      pop();
    } catch (error) {
      await toast.hide();
      await handleMutationError(error, "create payment link", activeEnvironment);
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  if (isReadOnly) {
    return <ReadOnlyForm profileName={activeProfile?.name} navigationTitle="Create Payment Link" />;
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={buildNavigationTitle(`Payment Link · ${product.name}`, activeProfile?.name, activeEnvironment)}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Payment Link" icon={Icon.Link} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Product" text={product.name} />
      <Form.Description title="Price" text={formatPrice(price)} />

      <Form.Separator />

      <Form.TextField
        id="quantity"
        title="Quantity"
        placeholder="1"
        defaultValue="1"
        info="Default quantity for this product"
      />

      <Form.Checkbox
        id="allowPromotionCodes"
        label="Allow Promotion Codes"
        defaultValue={true}
        info="Let customers enter coupon codes"
      />

      <Form.Separator />

      <Form.Dropdown
        id="afterCompletionType"
        title="After Purchase"
        value={afterCompletionType}
        onChange={(value) => setAfterCompletionType(value as "redirect" | "hosted_confirmation")}
      >
        <Form.Dropdown.Item value="hosted_confirmation" title="Stripe Confirmation Page" icon={Icon.CheckCircle} />
        <Form.Dropdown.Item value="redirect" title="Redirect to URL" icon={Icon.Link} />
      </Form.Dropdown>

      {afterCompletionType === "redirect" ? (
        <Form.TextField
          id="redirectUrl"
          title="Redirect URL"
          placeholder="https://example.com/success"
          info="URL to redirect customers after successful payment"
        />
      ) : (
        <Form.TextArea
          id="customMessage"
          title="Custom Message"
          placeholder="Thank you for your purchase! (optional)"
          info="Optional custom message on the confirmation page"
        />
      )}
    </Form>
  );
}

/**
 * ProductListItem - Displays a product with its prices and payment link creation actions.
 *
 * Shows product name, default price, status (active/inactive), and available price options.
 * Allows selecting specific price for payment link creation.
 */
function ProductListItem({
  product,
  prices,
  canCreate,
  onSelectPrice,
}: {
  product: Stripe.Product;
  prices: Stripe.Price[];
  /** False while the rows still belong to another profile, environment or key. */
  canCreate: boolean;
  onSelectPrice: (product: Stripe.Product, price: Stripe.Price) => void;
}) {
  const defaultPrice = prices[0];

  return (
    <List.Item
      key={product.id}
      title={product.name || "Unnamed Product"}
      subtitle={defaultPrice ? formatPrice(defaultPrice) : "No prices"}
      icon={{ source: Icon.Box, tintColor: "#635bff" }}
      accessories={[
        { text: product.active ? "Active" : "Inactive" },
        { text: `${prices.length} price${prices.length !== 1 ? "s" : ""}` },
      ]}
      actions={
        <ActionPanel>
          {canCreate && prices.length > 0 && (
            <>
              <Action
                title="Create Payment Link…"
                icon={Icon.Link}
                onAction={() => onSelectPrice(product, defaultPrice)}
              />
              {prices.length > 1 && (
                <ActionPanel.Section title="All Prices">
                  {prices.map((price) => (
                    <Action
                      key={price.id}
                      title={`Use ${formatPrice(price)}…`}
                      icon={Icon.Coins}
                      onAction={() => onSelectPrice(product, price)}
                    />
                  ))}
                </ActionPanel.Section>
              )}
            </>
          )}
          <ProfileSwitcherActions />
        </ActionPanel>
      }
    />
  );
}

/**
 * Product Selector View - Browse products and create payment links.
 *
 * Features:
 * - Lists all active products with their prices
 * - Shows product status and price count
 * - Quick creation with default price or choose specific price
 * - Empty state with link to create product in Stripe Dashboard
 *
 * Useful for quickly generating shareable payment links for existing products.
 */
function ProductSelector() {
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const scope = useStripeScope();
  const { dashboardUrl } = useStripeDashboard();
  const stripe = useStripeClient();
  const { push } = useScopedPush();

  const { isLoading, data, error, revalidate } = useCachedPromise(
    async (scope: StripeScope) => {
      if (!stripe) {
        throw new Error(`Stripe ${scope.environment} API key is not configured`);
      }

      // One sequential list of active prices with their products, instead of a request per product: a burst of
      // parallel price requests hits Stripe's rate limit on accounts with many products.
      const prices: Stripe.Price[] = [];
      let startingAfter: string | undefined;
      for (let page = 0; page < MAX_PRICE_PAGES; page++) {
        const result = await stripe.prices.list({
          active: true,
          limit: 100,
          expand: ["data.product"],
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        });
        prices.push(...result.data);
        if (!result.has_more || result.data.length === 0) break;
        startingAfter = result.data[result.data.length - 1].id;
      }
      const productsWithPrices = groupPricesByProduct(prices);

      return { scope, products: productsWithPrices };
    },
    [scope],
    {
      // Never show (and act on) the previous account's or environment's products while the new scope loads.
      keepPreviousData: false,
      // A read-only account cannot create links, so there is nothing to load. Without a key, ListContainer shows the
      // missing-key state instead.
      execute: !isReadOnly && stripe !== null,
      onError: (error) => handleStripeError(error, "load products", activeEnvironment),
    },
  );

  const loadedScope = data?.scope;
  const canCreate = !!loadedScope && isSameScope(loadedScope, scope);

  const handleSelectPrice = (product: Stripe.Product, price: Stripe.Price) => {
    if (!loadedScope || !canCreate) return;
    // Pushed unwrapped: the form shares this list's profile provider.
    push(<CreatePaymentLinkForm product={product} price={price} scope={loadedScope} />);
  };

  const productsData = data?.products ?? [];

  return (
    <ListContainer isLoading={!isReadOnly && isLoading} searchBarPlaceholder="Search products">
      {isReadOnly ? (
        <ReadOnlyEmptyView profileName={activeProfile?.name} />
      ) : error && productsData.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Products"
          description={parseStripeError(error, activeEnvironment)}
          actions={
            <ActionPanel>
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      ) : productsData.length === 0 ? (
        <List.EmptyView
          title="No Active Products"
          description="Create a product in the Stripe Dashboard first."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Create Product" url={`${dashboardUrl}/products/create`} icon={Icon.Plus} />
              <ProfileSwitcherActions />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`Products (${productsData.length})`}>
          {productsData.map(({ product, prices }) => (
            <ProductListItem
              key={product.id}
              product={product}
              prices={prices}
              canCreate={canCreate}
              onSelectPrice={handleSelectPrice}
            />
          ))}
        </List.Section>
      )}
    </ListContainer>
  );
}

export default withProfileContext(ProductSelector);
