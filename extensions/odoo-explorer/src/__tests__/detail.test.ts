import { describe, expect, it } from "vitest";
import { buildDetailMarkdown, pickDetailFields } from "../lib/detail";
import { FieldMeta, ModelConfig } from "../lib/types";

const config: ModelConfig = {
  model: "sale.order",
  title: "Sale Orders",
  titleField: "name",
  subtitleFields: ["partner_id"],
  searchFields: ["name"],
  listFields: ["name", "state"],
  orderBy: "id desc",
  filters: [{ key: "all", title: "All", domain: [] }],
  columns: [{ field: "state" }, { field: "amount_total" }],
};

const meta: Record<string, FieldMeta> = {
  name: { string: "Order Reference", type: "char" },
  partner_id: { string: "Customer", type: "many2one" },
  state: {
    string: "Status",
    type: "selection",
    selection: [
      ["draft", "Quotation"],
      ["sale", "Sales Order"],
    ],
  },
  amount_total: { string: "Total", type: "monetary" },
  image_1920: { string: "Image", type: "binary" },
  order_line: { string: "Order Lines", type: "one2many" },
  tag_ids: { string: "Tags", type: "many2many" },
  note: { string: "Terms", type: "html" },
  date_order: { string: "Order Date", type: "datetime" },
};

describe("pickDetailFields", () => {
  it("returns configured detail fields when present", () => {
    const result = pickDetailFields({ ...config, detailFields: ["name", "state"] }, meta);
    expect(result).toEqual(["name", "state"]);
  });

  it("keeps only identity, status and search fields and excludes unrelated readable fields", () => {
    const result = pickDetailFields(config, meta);
    expect(result).toEqual(["name", "partner_id", "state", "amount_total"]);
    expect(result).not.toContain("note");
    expect(result).not.toContain("date_order");
    expect(result).not.toContain("image_1920");
  });

  it("includes configured search fields that identify the record", () => {
    const result = pickDetailFields(
      { ...config, searchFields: ["name", "client_order_ref"] },
      {
        ...meta,
        client_order_ref: { string: "Customer Reference", type: "char" },
      },
    );
    expect(result).toContain("client_order_ref");
  });

  it("filters identity fields through metadata", () => {
    const withoutTotal = Object.fromEntries(Object.entries(meta).filter(([field]) => field !== "amount_total"));
    const result = pickDetailFields(config, withoutTotal);
    expect(result).toEqual(["name", "partner_id", "state"]);
  });

  it("falls back to configured fields when metadata is unavailable", () => {
    expect(pickDetailFields(config, {})).toEqual(["name", "partner_id", "state", "amount_total"]);
  });
});

describe("buildDetailMarkdown", () => {
  it("renders a title and formatted field rows", () => {
    const record = {
      id: 7,
      name: "SO007",
      partner_id: [3, "Azure Interior"],
      state: "sale",
      amount_total: 1250,
      currency_id: [1, "USD"],
      note: false,
    };
    const result = buildDetailMarkdown(record, ["name", "partner_id", "state", "amount_total", "note"], meta, config);
    const expectedTotal = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(1250);
    expect(result.title).toBe("SO007");
    expect(result.markdown).toContain("# SO007");
    expect(result.markdown).toContain("- **Order Reference:** SO007");
    expect(result.markdown).toContain("- **Customer:** Azure Interior");
    expect(result.markdown).toContain("- **Status:** Sales Order");
    expect(result.markdown).toContain(`- **Total:** ${expectedTotal}`);
    expect(result.markdown).not.toContain("Terms");
  });

  it("escapes markdown in titles and values", () => {
    const result = buildDetailMarkdown(
      { id: 1, name: "SO[1](https://evil.example)", partner_id: [3, "**Evil** Corp"] },
      ["name", "partner_id"],
      meta,
      config,
    );
    expect(result.markdown).toContain("# SO\\[1\\]\\(https://evil.example\\)");
    expect(result.markdown).toContain("- **Customer:** \\*\\*Evil\\*\\* Corp");
    expect(result.markdown).not.toContain("](https://evil.example)");
  });

  it("falls back to display_name or the record id for the title", () => {
    const withDisplay = buildDetailMarkdown({ id: 7, display_name: "SO007 Display" }, ["name"], meta, config);
    expect(withDisplay.title).toBe("SO007 Display");
    const withoutTitle = buildDetailMarkdown({ id: 7 }, ["name"], meta, config);
    expect(withoutTitle.title).toBe("Sale Orders #7");
    expect(withoutTitle.markdown).toContain("_No readable fields._");
  });
});
