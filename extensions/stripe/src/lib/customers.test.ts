import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import {
  buildCustomerSearchQuery,
  getCustomerId,
  getCustomerLabel,
  isDeletedCustomer,
  isExpandedCustomer,
} from "@src/lib/customers";

const customer = (fields: Partial<Stripe.Customer>): Stripe.Customer =>
  ({ id: "cus_1", object: "customer", email: null, name: null, ...fields }) as Stripe.Customer;
const deleted = { id: "cus_2", object: "customer", deleted: true } as Stripe.DeletedCustomer;

describe("isExpandedCustomer", () => {
  it("is true only for expanded, non-deleted customers", () => {
    expect(isExpandedCustomer(customer({}))).toBe(true);
    expect(isExpandedCustomer("cus_1")).toBe(false);
    expect(isExpandedCustomer(deleted)).toBe(false);
    expect(isExpandedCustomer(null)).toBe(false);
    expect(isExpandedCustomer(undefined)).toBe(false);
  });
});

describe("isDeletedCustomer", () => {
  it("is true only for deleted customers", () => {
    expect(isDeletedCustomer(deleted)).toBe(true);
    expect(isDeletedCustomer(customer({}))).toBe(false);
    expect(isDeletedCustomer("cus_1")).toBe(false);
  });
});

describe("getCustomerId", () => {
  it("reads the id from every shape", () => {
    expect(getCustomerId("cus_9")).toBe("cus_9");
    expect(getCustomerId(customer({ id: "cus_3" }))).toBe("cus_3");
    expect(getCustomerId(deleted)).toBe("cus_2");
    expect(getCustomerId(null)).toBeNull();
  });
});

describe("getCustomerLabel", () => {
  it("prefers email, then name, then id", () => {
    expect(getCustomerLabel(customer({ email: "a@b.co", name: "Ann" }))).toBe("a@b.co");
    expect(getCustomerLabel(customer({ name: "Ann" }))).toBe("Ann");
    expect(getCustomerLabel(customer({}))).toBe("cus_1");
  });

  it("labels ids, deleted customers and missing customers", () => {
    expect(getCustomerLabel("cus_9")).toBe("cus_9");
    expect(getCustomerLabel(deleted)).toBe("cus_2 (deleted)");
    expect(getCustomerLabel(null)).toBe("Unknown Customer");
    expect(getCustomerLabel(undefined, "this customer")).toBe("this customer");
  });
});

describe("buildCustomerSearchQuery", () => {
  it("returns null for empty or short input so the list is used", () => {
    expect(buildCustomerSearchQuery("")).toBeNull();
    expect(buildCustomerSearchQuery("   ")).toBeNull();
    expect(buildCustomerSearchQuery("jo")).toBeNull();
    expect(buildCustomerSearchQuery(" mailto:a ")).toBeNull();
  });

  it("searches by email and escapes quotes", () => {
    expect(buildCustomerSearchQuery("jane")).toBe('email~"jane"');
    expect(buildCustomerSearchQuery("mailto:jane@x.com")).toBe('email~"jane@x.com"');
    expect(buildCustomerSearchQuery('a"b\\c')).toBe('email~"a\\"b\\\\c"');
  });

  it("passes field queries through", () => {
    expect(buildCustomerSearchQuery('name:"Jane"')).toBe('name:"Jane"');
  });
});
