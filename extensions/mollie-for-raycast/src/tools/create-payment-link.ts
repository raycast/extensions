import { Tool } from "@raycast/api";
import { formatAmount } from "../format";
import { isTestMode, list, mollie, PaymentLink, Profile, toAmount, withMollie } from "../mollie";

type Input = {
  /** Amount the customer pays, e.g. 25.5. */
  amount: number;
  /** Three-letter currency code. Defaults to EUR. */
  currency?: string;
  /** What the payment is for. The customer sees it. */
  description: string;
  /** True if the link can be paid more than once, e.g. for a product or donation page. */
  reusable?: boolean;
};

function money(input: Input) {
  const currency = (input.currency ?? "EUR").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Give the currency as a three-letter code, e.g. EUR");
  if (!(input.amount > 0)) throw new Error("The amount has to be more than 0");
  if (!input.description?.trim()) throw new Error("Add a description, the customer sees it");
  return toAmount(input.amount, currency);
}

async function profile() {
  const { items } = await list<Profile>("/profiles");
  const active = items.find((p) => p.status !== "blocked");
  if (!active) throw new Error("No active website profile in this Mollie account");
  return active;
}

// Wrapped like the tool itself: looking up the profile needs the access token.
export const confirmation: Tool.Confirmation<Input> = withMollie(async (input: Input) => ({
  message: isTestMode() ? "Create this test payment link?" : "Create this payment link?",
  info: [
    { name: "Amount", value: formatAmount(money(input)) },
    { name: "Description", value: input.description },
    { name: "Reusable", value: input.reusable ? "Yes" : "No" },
    { name: "Profile", value: (await profile()).name },
  ],
}));

/** Creates a Mollie payment link and returns its URL. */
export default withMollie(async (input: Input) => {
  const { id, name } = await profile();
  const link = await mollie<PaymentLink>("/payment-links", {
    method: "POST",
    body: {
      profileId: id,
      description: input.description,
      amount: money(input),
      reusable: input.reusable ?? false,
    },
  });
  return { url: link._links.paymentLink.href, amount: formatAmount(money(input)), profile: name };
});
