import { describe, expect, it } from "vitest";
import {
  formatBoolean,
  formatCell,
  formatDate,
  formatFieldValue,
  formatMany2One,
  escapeMarkdown,
  formatMoney,
  formatSelection,
  recordTitle,
  stateTone,
  stripHtml,
  truncate,
} from "../lib/format";

describe("formatMoney", () => {
  it("formats using ISO currency codes", () => {
    const expected = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(1234.5);
    expect(formatMoney(1234.5, [1, "USD"])).toBe(expected);
  });

  it("appends non-ISO currency names", () => {
    expect(formatMoney(100, [1, "US Dollars"])).toContain("100.00");
    expect(formatMoney(100, [1, "US Dollars"])).toContain("US Dollars");
  });

  it("returns empty for missing values", () => {
    expect(formatMoney(false)).toBe("");
    expect(formatMoney(null)).toBe("");
    expect(formatMoney(undefined)).toBe("");
  });
});

describe("formatMany2One", () => {
  it("returns the display name of a relation tuple", () => {
    expect(formatMany2One([7, "Azure Interior"])).toBe("Azure Interior");
  });

  it("returns empty for missing values", () => {
    expect(formatMany2One(false)).toBe("");
    expect(formatMany2One(null)).toBe("");
    expect(formatMany2One([])).toBe("");
  });
});

describe("formatSelection", () => {
  const meta = {
    string: "State",
    type: "selection",
    selection: [
      ["draft", "Quotation"],
      ["sale", "Sales Order"],
    ] as Array<[string, string]>,
  };

  it("maps a key to its label", () => {
    expect(formatSelection("draft", meta)).toBe("Quotation");
  });

  it("falls back to the raw value when unknown", () => {
    expect(formatSelection("weird", meta)).toBe("weird");
  });
});

describe("formatDate", () => {
  it("formats date-only values without timezone drift", () => {
    const expected = new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
    }).format(new Date(2025, 0, 31));
    expect(formatDate("2025-01-31")).toBe(expected);
  });

  it("formats datetime values as UTC input", () => {
    const expected = new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(Date.UTC(2025, 0, 31, 23, 30)));
    expect(formatDate("2025-01-31 23:30:00", true)).toBe(expected);
  });

  it("returns empty for missing values", () => {
    expect(formatDate(false)).toBe("");
    expect(formatDate(null)).toBe("");
  });
});

describe("formatBoolean", () => {
  it("formats booleans", () => {
    expect(formatBoolean(true)).toBe("Yes");
    expect(formatBoolean(false)).toBe("No");
    expect(formatBoolean(null)).toBe("");
  });
});

describe("stripHtml and truncate", () => {
  it("strips tags, scripts, styles and decodes entities", () => {
    expect(stripHtml("<p>Hello&nbsp;<b>World</b> &amp; friends</p><script>x()</script>")).toBe("Hello World & friends");
  });

  it("truncates long strings", () => {
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abc", 4)).toBe("abc");
  });

  it("escapes markdown syntax in record values", () => {
    expect(escapeMarkdown("[click](https://evil.example) **bold** `code` <b>")).toBe(
      "\\[click\\]\\(https://evil.example\\) \\*\\*bold\\*\\* \\`code\\` \\<b\\>",
    );
    expect(escapeMarkdown("$1,250.00")).toBe("$1,250.00");
  });
});

describe("formatFieldValue", () => {
  it("handles html, binary, relations and missing values", () => {
    expect(formatFieldValue("<p>Hi <b>there</b></p>", { string: "Desc", type: "html" })).toBe("Hi there");
    expect(formatFieldValue("c29tZQ==", { string: "File", type: "binary" })).toBe("[binary]");
    expect(
      formatFieldValue(
        [
          [1, "Tag A"],
          [2, "Tag B"],
        ],
        { string: "Tags", type: "many2many" },
      ),
    ).toBe("Tag A, Tag B");
    expect(formatFieldValue([1, 2, 3], { string: "Tags", type: "many2many" })).toBe("3 records");
    expect(formatFieldValue([1], { string: "Tags", type: "many2many" })).toBe("1 record");
    expect(formatFieldValue(false, { string: "Active", type: "boolean" })).toBe("");
  });
});

describe("formatCell", () => {
  it("formats monetary columns with the record currency", () => {
    const expected = new Intl.NumberFormat(undefined, { style: "currency", currency: "EUR" }).format(250);
    const cell = formatCell(
      { id: 1, amount_total: 250, currency_id: [1, "EUR"] },
      { field: "amount_total", format: "money" },
    );
    expect(cell.text).toBe(expected);
  });

  it("uses the monetary currency_field from metadata when no column currency is configured", () => {
    const expected = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(500);
    const cell = formatCell(
      { id: 1, expected_revenue: 500, company_currency: [1, "USD"] },
      { field: "expected_revenue", format: "money" },
      { expected_revenue: { string: "Expected Revenue", type: "monetary", currency_field: "company_currency" } },
    );
    expect(cell.text).toBe(expected);
  });

  it("formats state columns with selection labels and tones", () => {
    const cell = formatCell(
      { id: 1, state: "sale" },
      { field: "state", format: "state" },
      {
        state: {
          string: "Status",
          type: "selection",
          selection: [
            ["draft", "Quotation"],
            ["sale", "Sales Order"],
          ],
        },
      },
    );
    expect(cell.text).toBe("Sales Order");
    expect(cell.tone).toBe("green");
  });

  it("infers formats from field metadata", () => {
    const cell = formatCell(
      { id: 1, date_order: "2025-01-31 10:00:00" },
      { field: "date_order" },
      { date_order: { string: "Order Date", type: "datetime" } },
    );
    expect(cell.text).toBe(
      new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(Date.UTC(2025, 0, 31, 10, 0))),
    );
  });
});

describe("recordTitle", () => {
  const config = { titleField: "name", title: "Invoices" };

  it("uses the title field when present", () => {
    expect(recordTitle({ id: 1, name: "INV/2025/0001" }, config, { name: { string: "Number", type: "char" } })).toBe(
      "INV/2025/0001",
    );
  });

  it("falls back to display_name and then the record id", () => {
    expect(recordTitle({ id: 1, name: "/", display_name: "Draft Invoice" }, config)).toBe("Draft Invoice");
    expect(recordTitle({ id: 9, name: "/" }, config)).toBe("Invoices #9");
  });
});

describe("stateTone", () => {
  it("maps common Odoo states to tones", () => {
    expect(stateTone("sale")).toBe("green");
    expect(stateTone("draft")).toBe("orange");
    expect(stateTone("cancel")).toBe("red");
    expect(stateTone("unknown-state")).toBe("neutral");
    expect(stateTone(42)).toBe("neutral");
  });
});
