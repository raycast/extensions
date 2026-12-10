import { describe, expect, it } from "vitest";
import { accountFixture } from "@src/lib/fixtures/stripe";
import { formatDateOfBirth, groupAccounts, toAccountViewModel } from "@src/lib/mappers/connected-accounts";

const address = { line1: "Hauptstr. 1", line2: null, city: "Berlin", state: null, postal_code: "10115", country: "DE" };

describe("toAccountViewModel", () => {
  it("maps a fully enabled company account", () => {
    const vm = toAccountViewModel(accountFixture({ company: { name: "Acme GmbH", address } }));
    expect(vm).toMatchObject({
      name: "Acme GmbH",
      subtitle: "owner@example.com",
      status: "enabled",
      fullyEnabled: true,
      statusLabel: "Fully Enabled",
      typeLabel: "Express",
      capabilities: "card_payments, transfers",
      ownerTitle: "Company Details",
      companyName: "Acme GmbH",
      address: "Hauptstr. 1, Berlin, 10115, DE",
      defaultCurrency: "EUR",
    });
  });

  it("prefers the individual's full name and formats the date of birth", () => {
    const vm = toAccountViewModel(
      accountFixture({
        payouts_enabled: false,
        individual: { first_name: "Jenny", last_name: "Rosen", dob: { day: 1, month: 2, year: 1990 } },
      }),
    );
    expect(vm.name).toBe("Jenny Rosen");
    expect(vm.personName).toBe("Jenny Rosen");
    expect(vm.dateOfBirth).toBe("1/2/1990");
    expect(vm.status).toBe("charges_only");
    expect(vm.statusLabel).toBe("Limited");
    expect(vm.ownerTitle).toBe("Individual Details");
  });

  it("falls back to the email, then the id", () => {
    expect(toAccountViewModel(accountFixture()).name).toBe("owner@example.com");
    // The email is not repeated as the subtitle.
    expect(toAccountViewModel(accountFixture({ default_currency: "eur" })).subtitle).toBe("EUR");
    const bare = toAccountViewModel(
      accountFixture({ email: null, default_currency: undefined, capabilities: undefined, charges_enabled: false }),
    );
    expect(bare.name).toBe("acct_123");
    expect(bare.subtitle).toBeUndefined();
    expect(bare.capabilities).toBeUndefined();
    expect(bare.status).toBe("limited");
  });
});

describe("formatDateOfBirth", () => {
  it("needs every part", () => expect(formatDateOfBirth({ day: 1, month: null, year: 1990 })).toBeUndefined());
});

describe("groupAccounts", () => {
  it("splits fully enabled and limited accounts", () => {
    const sections = groupAccounts(
      [accountFixture({ id: "a" }), accountFixture({ id: "b", payouts_enabled: false })].map(toAccountViewModel),
    );
    expect(sections.map((s) => s.title)).toEqual(["Fully Enabled (1)", "Limited Access (1)"]);
  });
});
