#!/usr/bin/env node
/**
 * Demo API for screenshots and local testing: serves made-up data (no real people, no real account) for every
 * Crossly /v1 endpoint the extension calls, in the same shapes the real API answers with.
 *
 *   node scripts/mock-server.mjs            # http://localhost:4599
 *   PORT=5000 node scripts/mock-server.mjs
 *
 * Then set the extension's "Crossly URL" preference to http://localhost:4599 and the token to any value starting
 * with crossly_pat_ (a token of "crossly_pat_invalid" answers 401, to see the invalid-token screens).
 * Any path prefix before /v1/ is accepted, so http://localhost:4599/api works too.
 */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT) || 4599;
const ORIGIN = `http://localhost:${PORT}`;
const DAY = 86_400_000;
const now = Date.now();
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const id = (n, prefix = "0000") => `${prefix}0000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ─── Demo catalog ─────────────────────────────────────────────────────────────

const PLATFORMS = [
  ["ebay", "eBay"],
  ["poshmark", "Poshmark"],
  ["mercari", "Mercari"],
  ["depop", "Depop"],
  ["grailed", "Grailed"],
  ["vinted", "Vinted"],
  ["etsy", "Etsy"],
  ["facebook", "Facebook Marketplace"],
  ["crossly", "Crossly"],
];
const platformUrl = {
  ebay: (x) => `https://www.ebay.com/itm/${x}`,
  poshmark: (x) => `https://poshmark.com/listing/${x}`,
  mercari: (x) => `https://www.mercari.com/us/item/${x}/`,
  depop: (x) => `https://www.depop.com/products/${x}/`,
  grailed: (x) => `https://www.grailed.com/listings/${x}`,
};

const COLORS = ["#1f6f5c", "#7a4b94", "#b5523b", "#2f5d8a", "#8a6d2f", "#3d3d3d", "#a23b5f", "#4b7a2f"];
const image = (n) => `${ORIGIN}/img/${n}.svg`;

// [title, brand, size, condition, price, cost, status, live platforms, sku, location]
const SEED = [
  [
    "Nike Air Max 90 Infrared",
    "Nike",
    "10",
    "like_new",
    129,
    42,
    "active",
    ["ebay", "poshmark", "mercari"],
    "SHOE-0142",
    "Rack A · Bin 3",
  ],
  [
    "Patagonia Better Sweater Fleece Jacket",
    "Patagonia",
    "M",
    "good",
    68,
    18,
    "active",
    ["poshmark", "depop", "ebay"],
    "TOP-0388",
    "Rack B · Bin 1",
  ],
  [
    "Levi's 501 Vintage Jeans 1990s",
    "Levi's",
    "32x30",
    "good",
    74,
    12,
    "active",
    ["depop", "grailed", "ebay"],
    "BTM-0219",
    "Rack C · Bin 4",
  ],
  [
    "Carhartt Detroit Jacket Duck Canvas",
    "Carhartt",
    "L",
    "fair",
    145,
    35,
    "active",
    ["grailed", "ebay"],
    "OUT-0077",
    "Rack B · Bin 6",
  ],
  [
    "Coach Tabby Shoulder Bag 26",
    "Coach",
    "One Size",
    "like_new",
    210,
    88,
    "active",
    ["poshmark", "mercari", "ebay"],
    "BAG-0031",
    "Shelf 2",
  ],
  [
    'Lululemon Align Leggings 25"',
    "Lululemon",
    "6",
    "good",
    52,
    14,
    "active",
    ["poshmark", "mercari"],
    "BTM-0402",
    "Rack A · Bin 7",
  ],
  [
    "Arc'teryx Atom LT Hoody",
    "Arc'teryx",
    "S",
    "like_new",
    180,
    60,
    "active",
    ["ebay", "grailed", "depop"],
    "OUT-0091",
    "Rack B · Bin 2",
  ],
  [
    "New Balance 550 White Green",
    "New Balance",
    "9.5",
    "new",
    115,
    70,
    "active",
    ["ebay", "mercari"],
    "SHOE-0158",
    "Rack A · Bin 1",
  ],
  ["Ralph Lauren Cable Knit Sweater", "Ralph Lauren", "XL", "good", 58, 9, "draft", [], "TOP-0411", "Rack C · Bin 2"],
  ["Pokémon Charizard Holo Base Set PSA 7", "Pokémon", "", "good", 640, 380, "active", ["ebay"], "TCG-0012", "Safe"],
  ["Vintage Harley-Davidson Tee 1998", "Harley-Davidson", "L", "fair", 95, 6, "sold", [], "TOP-0350", "Sold bin"],
  [
    "Dr. Martens 1460 Smooth Leather Boots",
    "Dr. Martens",
    "8",
    "good",
    89,
    28,
    "active",
    ["depop", "poshmark", "mercari"],
    "SHOE-0166",
    "Rack A · Bin 5",
  ],
  ["Stanley Quencher 40oz Rose Quartz", "Stanley", "", "new", 45, 22, "draft", [], "HOME-0051", "Shelf 4"],
  [
    "Free People Adella Slip Dress",
    "Free People",
    "S",
    "like_new",
    64,
    15,
    "active",
    ["poshmark", "depop"],
    "DRS-0120",
    "Rack C · Bin 6",
  ],
  ["Nintendo Switch OLED White Console", "Nintendo", "", "like_new", 265, 190, "sold", [], "ELEC-0044", "Sold bin"],
  [
    "The North Face Nuptse 1996 Puffer",
    "The North Face",
    "M",
    "good",
    175,
    55,
    "active",
    ["ebay", "grailed", "poshmark", "mercari"],
    "OUT-0102",
    "Rack B · Bin 4",
  ],
];

const listings = SEED.map((s, i) => {
  const [title, brand, size, condition, price, , status, live, sku] = s;
  const listingId = id(i + 1, "1111");
  const created = (i * 2 + 1) * DAY + i * 3_600_000;
  const platformListings = live.map((p, j) => {
    const remote = String(3_100_000_000 + i * 97 + j * 13);
    return {
      id: id(i * 10 + j + 1, "2222"),
      platform: p,
      platformListingId: remote,
      platformListingUrl: platformUrl[p] ? platformUrl[p](remote) : null,
      status: "active",
      listedAt: iso(created - 3_600_000),
      views: 20 + ((i * 37 + j * 11) % 140),
      favorites: (i * 7 + j * 3) % 25,
      errorMessage: null,
    };
  });
  if (status === "sold") {
    platformListings.push({
      id: id(i * 10 + 9, "2222"),
      platform: "ebay",
      platformListingId: String(3_200_000_000 + i),
      platformListingUrl: platformUrl.ebay(String(3_200_000_000 + i)),
      status: "sold",
      listedAt: iso(created),
      views: 210,
      favorites: 14,
      errorMessage: null,
    });
  }
  return {
    id: listingId,
    title,
    name: null,
    description: `${title}. ${condition === "new" ? "Brand new with tags." : "Gently used, no major flaws."} Ships within 1 business day from a smoke-free home.`,
    price: price.toFixed(2),
    currency: "USD",
    images: [image(i)],
    status,
    condition,
    brand,
    size: size || null,
    sku,
    quantity: 1,
    quantityAvailable: status === "sold" ? 0 : 1,
    createdAt: iso(created),
    updatedAt: iso(created - DAY / 2),
    soldAt: status === "sold" ? iso(DAY * 3) : null,
    pricing: {
      avgAsking: status === "active" ? { amount: price, currency: "USD", count: live.length } : null,
      avgSale: status === "sold" ? { amount: price, currency: "USD", count: 1 } : null,
    },
    platformListings,
  };
});

const inventory = SEED.map((s, i) => {
  const [title, brand, size, condition, price, cost, status, , sku, location] = s;
  const [warehouseLocation, storageBin] = location.split(" · ");
  return {
    id: id(i + 1, "3333"),
    sku,
    defaultTitle: title,
    quantity: status === "sold" ? 0 : i % 5 === 0 ? 3 : 1,
    quantityAvailable: status === "sold" ? 0 : i % 5 === 0 ? 2 : 1,
    quantityReserved: i % 5 === 0 ? 1 : 0,
    quantitySold: status === "sold" ? 1 : i % 4,
    originalPrice: price.toFixed(2),
    costBasisCents: cost * 100,
    condition,
    brand,
    size: size || null,
    images: [image(i)],
    warehouseLocation,
    storageBin: storageBin ?? null,
    storageNote: i === 9 ? "Graded slab, top-loader sleeve" : null,
    status: "active",
    labels: i % 3 === 0 ? ["Q4 haul"] : i % 3 === 1 ? ["Estate sale"] : [],
    notes: null,
    category: { main: i === 9 ? "Collectibles" : "Clothing", sub: null },
    createdAt: iso((i * 2 + 2) * DAY),
  };
});

// Sales: a few today, then spread over the last 30 days. Fees roughly per marketplace.
const FEE = { ebay: 0.1325, poshmark: 0.2, mercari: 0.1, depop: 0.033, grailed: 0.09, crossly: 0.05 };
const SALE_PLAN = [
  [0, "ebay", 0.05],
  [1, "poshmark", 0.12],
  [4, "mercari", 0.2],
  [11, "depop", 0.4],
  [6, "ebay", 1.3],
  [7, "ebay", 2.1],
  [10, "ebay", 2.8],
  [14, "ebay", 3.2],
  [2, "grailed", 4.5],
  [5, "poshmark", 5.6],
  [13, "depop", 6.4],
  [3, "grailed", 9],
  [15, "mercari", 12],
  [1, "depop", 15],
  [12, "mercari", 19],
  [8, "poshmark", 23],
  [0, "mercari", 27],
  [4, "ebay", 33],
];
const sales = SALE_PLAN.map(([i, platform, daysAgo], n) => {
  const s = SEED[i];
  const price = Math.round(s[4] * (0.85 + ((n * 7) % 10) / 100) * 100) / 100;
  const fee = Math.round(price * FEE[platform] * 100) / 100;
  const ship = platform === "ebay" || platform === "grailed" ? 8.5 : 0;
  return {
    id: id(n + 1, "4444"),
    listingId: listings[i].id,
    inventoryItemId: inventory[i].id,
    orderId: id(n + 1, "5555"),
    platform,
    platformOrderId: `${platform.toUpperCase().slice(0, 2)}-${20_000_000 + n * 7919}`,
    salePrice: price.toFixed(2),
    currency: null,
    platformFee: fee.toFixed(2),
    shippingCost: ship.toFixed(2),
    costOfGoods: s[5].toFixed(2),
    netProfit: (price - fee - ship - s[5]).toFixed(2),
    detectedBy: "poller",
    detectedAt: iso(daysAgo * DAY),
    cancelledAt: n === 13 ? iso(14 * DAY) : null,
  };
}).sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));

const offerItem = (i) => ({
  slug: `demo-${SEED[i][8].toLowerCase()}`,
  title: SEED[i][0],
  priceCents: SEED[i][4] * 100,
  active: true,
});
const offers = [
  { i: [4], amount: 175, status: "pending", msg: "Would you take $175? Can pay right away.", ago: 0.08 },
  { i: [6], amount: 150, status: "pending", msg: null, ago: 0.3 },
  { i: [1, 11], amount: 135, status: "pending", msg: "Bundle offer for both, thanks!", ago: 0.6 },
  { i: [15], amount: 160, status: "pending", msg: "Is this still available?", ago: 1.1, parent: true },
  { i: [0], amount: 110, status: "accepted", msg: null, ago: 2 },
  { i: [3], amount: 95, status: "declined", msg: "Lowball, I know", ago: 3 },
  { i: [7], amount: 100, status: "countered", msg: null, ago: 4 },
  { i: [13], amount: 40, status: "expired", msg: null, ago: 6 },
].map((o, n) => {
  const items = o.i.map(offerItem);
  return {
    id: id(n + 1, "6666"),
    status: o.status,
    amountCents: o.amount * 100,
    listedTotalCents: items.reduce((s, x) => s + x.priceCents, 0),
    isBundle: items.length > 1,
    items,
    message: o.msg,
    parentOfferId: o.parent ? id(99, "6666") : null,
    expiresAt: iso(o.ago * DAY - 2 * DAY),
    decidedAt: o.status === "pending" ? null : iso(o.ago * DAY - 3_600_000),
    consumedAt: null,
    createdAt: iso(o.ago * DAY),
  };
});

const accounts = [
  ["ebay", "demo_closet"],
  ["poshmark", "democloset"],
  ["mercari", "democloset"],
  ["depop", "demo.closet"],
  ["grailed", "democloset"],
].map(([platform, user], n) => ({
  id: id(n + 1, "7777"),
  platform,
  accountSlot: 1,
  label: null,
  platformUsername: user,
  status: "active",
  lastSyncedAt: iso(600_000),
  createdAt: iso(90 * DAY),
}));
const connections = [
  {
    id: id(1, "8888"),
    platform: "etsy",
    isActive: true,
    shopUrl: "https://www.etsy.com/shop/DemoCloset",
    lastSeenActive: iso(3_600_000),
    tokenExpiresAt: null,
    createdAt: iso(60 * DAY),
    attachedToStore: null,
  },
];

// ─── HTTP ─────────────────────────────────────────────────────────────────────

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}
const fail = (res, status, code, message) => send(res, status, { error: { code, message } });

function page(url, max = 100, def = 25) {
  const p = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = Math.min(max, Math.max(1, Number(url.searchParams.get("limit")) || def));
  return { p, limit, offset: (p - 1) * limit };
}

function listingRow(l) {
  const { platformListings: _pl, ...row } = l;
  return { ...row, aiMedia: false, aiMediaDetected: false };
}

function searchHit(l) {
  return {
    type: "listings",
    id: l.id,
    title: l.title,
    subtitle: `$${l.price} · ${l.status}`,
    imageUrl: l.images[0],
    platforms: l.platformListings.filter((p) => p.status === "active").map((p) => p.platform),
    status: l.status,
    amountCents: Math.round(Number(l.price) * 100),
    currency: "USD",
    at: l.createdAt,
    matched: "title",
    href: `/listings/${l.id}/edit`,
    score: 0.7,
  };
}

function svg(n) {
  const s = SEED[Number(n) % SEED.length];
  const initials = s[1]
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const color = COLORS[Number(n) % COLORS.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
<rect width="600" height="600" rx="48" fill="${color}"/>
<text x="300" y="330" font-family="Helvetica, Arial, sans-serif" font-size="200" font-weight="700" fill="#fff" fill-opacity="0.92" text-anchor="middle">${initials}</text>
<text x="300" y="420" font-family="Helvetica, Arial, sans-serif" font-size="34" fill="#fff" fill-opacity="0.75" text-anchor="middle">${s[1].replace(/&/g, "&amp;")}</text>
</svg>`;
}

async function body(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);

  const img = /^\/img\/(\d+)\.svg$/.exec(url.pathname);
  if (img) {
    res.writeHead(200, { "Content-Type": "image/svg+xml" });
    return res.end(svg(img[1]));
  }

  const at = url.pathname.indexOf("/v1/");
  if (at === -1) return fail(res, 404, "not_found", "Demo server: unknown path.");
  const path = url.pathname.slice(at + 3); // "/listings/..."
  const auth = req.headers.authorization ?? "";
  if (!auth.startsWith("Bearer crossly_pat_") || auth === "Bearer crossly_pat_invalid") {
    return fail(res, 401, "unauthorized", "Invalid or missing personal access token.");
  }
  const m = req.method;
  let match;

  if (m === "GET" && path === "/me") {
    return send(res, 200, {
      userId: id(1, "9999"),
      email: "demo@example.com",
      displayName: "Demo Closet",
      subscriptionTier: "pro",
      subscriptionStatus: "active",
      patPrefix: "demo0000",
      scopes: [
        "listings:read",
        "listings:write",
        "inventory:read",
        "sales:read",
        "inbox:read",
        "inbox:write",
        "accounts:read",
      ],
    });
  }
  if (m === "GET" && path === "/platforms") {
    return send(res, 200, { data: PLATFORMS.map(([pid, name]) => ({ id: pid, name })) });
  }
  if (m === "GET" && path === "/accounts") return send(res, 200, { data: accounts });
  if (m === "GET" && path === "/connections") return send(res, 200, { data: connections });

  if (m === "GET" && path === "/listings") {
    const status = url.searchParams.get("status");
    const rows = listings.filter((l) => !status || l.status === status);
    const { p, limit, offset } = page(url);
    return send(res, 200, { data: rows.slice(offset, offset + limit).map(listingRow), pagination: { page: p, limit } });
  }
  if (m === "GET" && path === "/search") {
    const raw = (url.searchParams.get("q") ?? "").toLowerCase();
    const status = /status:(\w+)/.exec(raw)?.[1];
    const q = raw.replace(/status:\w+/, "").trim();
    const limit = Math.min(50, Number(url.searchParams.get("limit")) || 5);
    const hits = listings
      .filter((l) => !status || l.status === status)
      .filter((l) => [l.title, l.brand, l.sku].some((v) => v && v.toLowerCase().includes(q)))
      .slice(0, limit)
      .map(searchHit);
    return send(res, 200, {
      query: raw,
      groups: hits.length ? [{ type: "listings", total: hits.length, hits, seeAllHref: "/listings" }] : [],
      top: hits[0] ?? null,
      tookMs: 4,
    });
  }
  if (m === "GET" && (match = /^\/listings\/([^/]+)$/.exec(path))) {
    const l = listings.find((x) => x.id === match[1]);
    return l
      ? send(res, 200, { ...listingRow(l), platformListings: l.platformListings })
      : fail(res, 404, "not_found", "Listing not found.");
  }
  if (m === "DELETE" && (match = /^\/listings\/([^/]+)$/.exec(path))) {
    const l = listings.find((x) => x.id === match[1]);
    if (!l) return fail(res, 404, "not_found", "Listing not found.");
    const only = url.searchParams.get("platformListingIds")?.split(",").filter(Boolean);
    const targets = l.platformListings.filter((p) => !only || only.includes(p.id));
    for (const t of targets) t.status = "delisted";
    return send(res, 200, { jobs: targets.map((t) => ({ platform: t.platform, jobId: randomUUID() })) });
  }
  if (m === "POST" && path === "/listings/bulk-crosspost") {
    const b = await body(req);
    if (!Array.isArray(b.platforms) || b.platforms.length === 0) {
      return fail(res, 400, "invalid_request", "bulk-crosspost requires explicit `platforms`.");
    }
    return send(res, 200, {
      message: `Bulk crosspost queued for ${b.listingIds?.length ?? 0} listing(s).`,
      bulkJobId: randomUUID(),
    });
  }
  if (m === "POST" && path === "/listings") {
    const b = await body(req);
    if (!Array.isArray(b.platforms) || b.platforms.length === 0) {
      return fail(res, 400, "validation_error", "platforms: at least one platform is required.");
    }
    const listing = { id: randomUUID(), status: "draft", ...(b.data ?? {}) };
    return send(res, 201, {
      listing,
      jobs: b.platforms.filter((p) => p !== "vinted").map((platform) => ({ platform, jobId: randomUUID() })),
      skipped: b.platforms.includes("vinted") ? [{ platform: "vinted", reason: "Add a weight before listing" }] : [],
      bulkJobId: randomUUID(),
    });
  }

  if (m === "GET" && path === "/inventory") {
    const search = (url.searchParams.get("search") ?? "").toLowerCase();
    const status = url.searchParams.get("status");
    const rows = inventory
      .filter((x) => !status || x.status === status)
      .filter((x) => !search || [x.defaultTitle, x.brand, x.sku].some((v) => v && v.toLowerCase().includes(search)));
    const { p, limit, offset } = page(url);
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return send(res, 200, {
      data: rows.slice(offset, offset + limit),
      pagination: { page: p, limit, total, totalPages, pages: totalPages },
    });
  }

  if (m === "GET" && path === "/sales") {
    const { p, limit, offset } = page(url);
    const data = sales.slice(offset, offset + limit).map((s) => ({ ...s, appShare: null }));
    return send(res, 200, { data, pagination: { page: p, limit } });
  }

  if (m === "GET" && path === "/offers") {
    const status = url.searchParams.get("status");
    return send(res, 200, { offers: offers.filter((o) => !status || o.status === status) });
  }
  if (m === "POST" && (match = /^\/offers\/([^/]+)\/respond$/.exec(path))) {
    const o = offers.find((x) => x.id === match[1]);
    if (!o) return fail(res, 404, "not_found", "Offer not found");
    if (o.status !== "pending") {
      return fail(res, 409, "offer_not_pending", `This offer is ${o.status}, so it can no longer be responded to.`);
    }
    const b = await body(req);
    if (b.action === "counter" && !(b.counterCents >= 1)) {
      return fail(res, 400, "validation_error", "counterCents is required when action is counter.");
    }
    o.status = b.action === "accept" ? "accepted" : b.action === "decline" ? "declined" : "countered";
    o.decidedAt = new Date().toISOString();
    return send(res, 200, { ok: true, status: o.status, floorCents: null, floorSource: null });
  }

  return fail(res, 404, "not_found", `Demo server has no ${m} ${path}.`);
});

server.listen(PORT, () => {
  process.stdout.write(`Crossly demo API on ${ORIGIN} (set the extension's Crossly URL preference to ${ORIGIN})\n`);
});
