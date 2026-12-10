import { Form, ActionPanel, Action, Clipboard, popToRoot, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import type Stripe from "stripe";
import { withProfileContext } from "@src/components";
import { runMutation, useConfirmMutation } from "@src/components/mutations";
import { useProfileContext, useStripeClient } from "@src/hooks";
import { formatAmount, toMinorUnits } from "@src/lib/money";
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
  const { activeEnvironment } = useProfileContext();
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
      const percentOff = Number(values.percentOff);
      if (!Number.isFinite(percentOff) || percentOff <= 0 || percentOff > 100) {
        await showFailureToast("Enter a percentage between 0 and 100", { title: "Invalid Percent Off" });
        return;
      }
      couponParams.percent_off = percentOff;
      discountLabel = `${percentOff}% off`;
    } else {
      const currency = (values.currency || "usd").trim().toLowerCase();
      const major = Number(values.amountOff);
      const amountOff = Number.isFinite(major) ? toMinorUnits(major, currency) : NaN;
      if (!/^[a-z]{3}$/.test(currency) || !(amountOff > 0)) {
        await showFailureToast("Enter a positive amount and a 3-letter currency code", { title: "Invalid Amount Off" });
        return;
      }
      couponParams.amount_off = amountOff;
      couponParams.currency = currency;
      discountLabel = `${formatAmount(amountOff, currency)} off`;
    }

    if (values.duration === "repeating" && values.durationInMonths) {
      couponParams.duration_in_months = parseInt(values.durationInMonths, 10);
    }
    if (values.maxRedemptions) {
      couponParams.max_redemptions = parseInt(values.maxRedemptions, 10);
    }
    if (values.redeemBy) {
      couponParams.redeem_by = Math.floor(values.redeemBy.getTime() / 1000);
    }

    const durationLabel =
      values.duration === "repeating" ? `for ${couponParams.duration_in_months ?? "?"} months` : values.duration;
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
      action: () => stripe.coupons.create(couponParams, { idempotencyKey }),
    });
    inFlight.current = false;
    setIsLoading(false);

    if (coupon) {
      await Clipboard.copy(coupon.id);
      await popToRoot();
    }
  };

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
        <Form.TextField id="percentOff" title="Percent Off" placeholder="e.g., 25" info="Discount percentage (0-100)" />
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
          info="Number of months the coupon applies"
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
