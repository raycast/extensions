import { Form, ActionPanel, Action, Clipboard, popToRoot, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import type Stripe from "stripe";
import { withProfileContext } from "@src/components";
import { ReadOnlyForm, runMutation, useConfirmMutation } from "@src/components/mutations";
import { useProfileContext, useStripeClient } from "@src/hooks";
import { formatAmount, parseMajorAmount } from "@src/lib/money";
import { parseCurrencyCode, parseDurationInMonths, parseMaxRedemptions, parsePercentOff } from "@src/lib/coupons";
import { createIdempotencyKey } from "@src/lib/idempotency";

/**
 * Form values for creating a new Stripe coupon.
 */
interface CouponFormValues {
  id: string;
  name: string;
  discountType: "percentage" | "fixed";
  percentOff?: string;
  amountOff?: string;
  currency?: string;
  duration: "forever" | "once" | "repeating";
  durationInMonths?: string;
  maxRedemptions?: string;
  redeemBy?: Date;
}

/**
 * Create Coupon Form - Interactive form to create discount coupons.
 *
 * Features:
 * - Percentage-based or fixed-amount discounts
 * - Duration options: forever, once, or repeating (with month count)
 * - Optional redemption limits and expiration dates
 * - Custom or auto-generated coupon codes
 * - Automatically copies coupon ID to clipboard on creation
 *
 * Useful for quickly creating promotional codes for customers.
 */
function CreateCouponForm() {
  const stripe = useStripeClient();
  const { activeEnvironment, activeProfile, isReadOnly } = useProfileContext();
  const confirmMutation = useConfirmMutation();
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [duration, setDuration] = useState<"forever" | "once" | "repeating">("forever");
  const [isLoading, setIsLoading] = useState(false);
  const inFlight = useRef(false);

  const handleSubmit = async (values: CouponFormValues) => {
    if (!stripe || inFlight.current) {
      return;
    }

    const couponParams: Stripe.CouponCreateParams = {
      id: values.id.trim() || undefined,
      name: values.name.trim() || undefined,
      duration: values.duration,
    };

    let discountLabel: string;
    if (values.discountType === "percentage") {
      const percentOff = parsePercentOff(values.percentOff);
      if (!percentOff.ok) {
        await showFailureToast(percentOff.error, { title: "Invalid Percent Off" });
        return;
      }
      couponParams.percent_off = percentOff.value;
      discountLabel = `${percentOff.value}% off`;
    } else {
      const currency = parseCurrencyCode(values.currency || "usd");
      if (!currency.ok) {
        await showFailureToast(currency.error, { title: "Invalid Currency" });
        return;
      }
      // Strict: never rounds ("10.005" USD and "10.5" JPY are errors) and rejects "1e3", "0x10" and "12,50".
      const amountOff = parseMajorAmount(values.amountOff ?? "", currency.value);
      if (!amountOff.ok) {
        await showFailureToast(amountOff.error, { title: "Invalid Amount Off" });
        return;
      }
      couponParams.amount_off = amountOff.amount;
      couponParams.currency = currency.value;
      discountLabel = `${formatAmount(amountOff.amount, currency.value)} off`;
    }

    let durationLabel: string = values.duration;
    if (values.duration === "repeating") {
      const months = parseDurationInMonths(values.durationInMonths);
      if (!months.ok) {
        await showFailureToast(months.error, { title: "Invalid Duration" });
        return;
      }
      couponParams.duration_in_months = months.value;
      durationLabel = `for ${months.value} month${months.value === 1 ? "" : "s"}`;
    }
    const maxRedemptions = parseMaxRedemptions(values.maxRedemptions);
    if (!maxRedemptions.ok) {
      await showFailureToast(maxRedemptions.error, { title: "Invalid Max Redemptions" });
      return;
    }
    if (maxRedemptions.value !== undefined) {
      couponParams.max_redemptions = maxRedemptions.value;
    }
    if (values.redeemBy) {
      couponParams.redeem_by = Math.floor(values.redeemBy.getTime() / 1000);
    }

    const confirmed = await confirmMutation({
      title: "Create Coupon?",
      details: [
        `Discount: ${discountLabel}, ${durationLabel}`,
        `Code: ${couponParams.id ?? "auto-generated"}`,
        couponParams.max_redemptions ? `Max redemptions: ${couponParams.max_redemptions}` : null,
      ],
      primaryActionTitle: "Create Coupon",
      icon: Icon.PlusCircle,
      liveWarning: "Live mode: customers can redeem this coupon right away.",
    });
    if (!confirmed) return;

    inFlight.current = true;
    setIsLoading(true);
    const idempotencyKey = createIdempotencyKey("coupon");
    const coupon = await runMutation({
      progressTitle: "Creating coupon",
      successTitle: (created) => `Coupon ${created.id} created and copied`,
      failureContext: "create coupon",
      environment: activeEnvironment,
      readOnly: isReadOnly,
      profileName: activeProfile?.name,
      action: () => stripe.coupons.create(couponParams, { idempotencyKey }),
    });
    inFlight.current = false;
    setIsLoading(false);

    if (coupon) {
      await Clipboard.copy(coupon.id);
      await popToRoot();
    }
  };

  if (isReadOnly) {
    return <ReadOnlyForm profileName={activeProfile?.name} navigationTitle="Create Coupon" />;
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Coupon" icon={Icon.PlusCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Create a coupon for discounting charges" />

      <Form.TextField
        id="id"
        title="Coupon Code"
        placeholder="e.g., SUMMER2026 (optional - auto-generated if empty)"
        info="Unique identifier for the coupon (leave empty to auto-generate)"
      />

      <Form.TextField
        id="name"
        title="Coupon Name"
        placeholder="e.g., Summer Sale"
        info="Internal name for the coupon"
      />

      <Form.Separator />

      <Form.Dropdown
        id="discountType"
        title="Discount Type"
        value={discountType}
        onChange={(value) => setDiscountType(value as "percentage" | "fixed")}
      >
        <Form.Dropdown.Item value="percentage" title="Percentage Off" icon={Icon.TwoArrowsClockwise} />
        <Form.Dropdown.Item value="fixed" title="Fixed Amount Off" icon={Icon.Coins} />
      </Form.Dropdown>

      {discountType === "percentage" ? (
        <Form.TextField
          id="percentOff"
          title="Percent Off"
          placeholder="e.g., 25"
          info="Discount percentage above 0 and up to 100, with at most 2 decimals"
        />
      ) : (
        <>
          <Form.TextField
            id="amountOff"
            title="Amount Off"
            placeholder="e.g., 10.00"
            info="Fixed discount amount in major units (e.g. 10.00 USD, 1000 JPY)"
          />
          <Form.TextField id="currency" title="Currency" placeholder="USD" defaultValue="USD" />
        </>
      )}

      <Form.Separator />

      <Form.Dropdown
        id="duration"
        title="Duration"
        value={duration}
        onChange={(value) => setDuration(value as "forever" | "once" | "repeating")}
      >
        <Form.Dropdown.Item value="forever" title="Forever" icon={Icon.Star} />
        <Form.Dropdown.Item value="once" title="Once" icon={Icon.Circle} />
        <Form.Dropdown.Item value="repeating" title="Repeating" icon={Icon.Repeat} />
      </Form.Dropdown>

      {duration === "repeating" && (
        <Form.TextField
          id="durationInMonths"
          title="Duration (Months)"
          placeholder="e.g., 3"
          info="Number of months the coupon applies (required, at least 1)"
        />
      )}

      <Form.Separator />

      <Form.TextField
        id="maxRedemptions"
        title="Max Redemptions"
        placeholder="e.g., 100 (optional)"
        info="Maximum number of times this coupon can be redeemed"
      />

      <Form.DatePicker
        id="redeemBy"
        title="Expiration Date"
        info="Optional expiration date for the coupon"
        type={Form.DatePicker.Type.Date}
      />
    </Form>
  );
}

export default withProfileContext(CreateCouponForm);
