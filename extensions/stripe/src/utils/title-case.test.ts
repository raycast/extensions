import { describe, expect, it } from "vitest";
import { titleCase } from "@src/utils/title-case";

describe("titleCase", () => {
  // Expected values are what lodash startCase(camelCase(x)) returned, which this replaces.
  it.each([
    ["payment_intent", "Payment Intent"],
    ["succeeded", "Succeeded"],
    ["customer.subscription.created", "Customer Subscription Created"],
    ["charge.dispute.funds_withdrawn", "Charge Dispute Funds Withdrawn"],
    ["PAYMENT_INTENT", "Payment Intent"],
    ["requires_payment_method", "Requires Payment Method"],
    ["HTTPError", "Http Error"],
    ["camelCaseString", "Camel Case String"],
    ["kebab-case-string", "Kebab Case String"],
    ["  leading  spaces ", "Leading Spaces"],
    ["already Title Case", "Already Title Case"],
    ["ACH credit transfer", "Ach Credit Transfer"],
    ["sepa_debit", "Sepa Debit"],
    ["3d_secure", "3 D Secure"],
    ["card2", "Card 2"],
    ["v2_billing", "V 2 Billing"],
    ["abc123def", "Abc 123 Def"],
    ["iDEAL", "I Deal"],
    ["fooBAR", "Foo Bar"],
    ["FOObar", "Fo Obar"],
    ["123", "123"],
    ["a", "A"],
    ["", ""],
    ["__", ""],
  ])("%j -> %j", (input, expected) => expect(titleCase(input)).toBe(expected));

  it("keeps accented letters", () => {
    expect(titleCase("über_cool")).toBe("Über Cool");
  });
});
