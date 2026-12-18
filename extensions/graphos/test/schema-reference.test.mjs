import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSchema, parse, validate } from "graphql";
import { indexSchema, searchSchema } from "../src/schema-reference.ts";

const document = `
  schema { query: Catalog mutation: Write subscription: Watch }
  type Catalog {
    products(first: Int! = 10): [Product!]!
    product(id: ID!, currency: String): Product
  }
  type Product { price: Float! }
  type Write { updatePrice(id: ID!, price: Float!): Boolean! }
  type Watch { changed: Product }
`;
const index = indexSchema(document);

test("exact fields rank ahead of partial matches, including custom roots", () => {
  const [exact] = searchSchema(index, "product");
  assert.deepEqual(exact.items.map((item) => item.coordinate), ["Product", "Catalog.product"]);
  assert.equal(searchSchema(index, "Product.price")[0].items[0].signature, "price: Float!");
});

test("starters validate and only require inputs without defaults", () => {
  const schema = buildSchema(document);
  for (const [root, name, variables] of [
    ["Catalog", "products", {}],
    ["Catalog", "product", { id: null }],
    ["Write", "updatePrice", { id: null, price: null }],
  ]) {
    const field = index.byType.get(root).find((item) => item.coordinate === root + "." + name);
    assert.deepEqual(validate(schema, parse(field.starter.query)), []);
    assert.deepEqual(JSON.parse(field.starter.variables || "{}"), variables);
  }
});

test("subscriptions and nested fields have no run action", () => {
  for (const type of ["Watch", "Product"]) {
    assert.equal(index.byType.get(type)[0].starter, undefined);
  }
});
