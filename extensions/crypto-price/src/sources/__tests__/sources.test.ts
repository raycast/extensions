import { afterEach, expect, jest, test } from "@jest/globals";
import { fetchCoinGecko } from "../coingecko";
import { fetchKraken } from "../kraken";

// Stub the network: each test hands back one canned JSON body and inspects the URL asked for.
function mockFetch(body: unknown) {
  return jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body)));
}

function requestedUrl(fetchMock: ReturnType<typeof mockFetch>): string {
  return String(fetchMock.mock.calls[0][0]);
}

afterEach(() => {
  jest.restoreAllMocks();
});

test("CoinGecko prices Nano (XNO) by its coin id `nano`", async () => {
  const fetchMock = mockFetch([
    { id: "nano", symbol: "xno", current_price: 0.9, high_24h: 0.95, low_24h: 0.85, total_volume: 1200000 },
  ]);

  const coins = await fetchCoinGecko("USD", ["XNO"]);

  expect(requestedUrl(fetchMock)).toContain("ids=nano");
  expect(coins.XNO.name).toBe("Nano");
  expect(coins.XNO.price).toBe(0.9);
});

test("Kraken asks for Nano under its NANO asset code and reports it as XNO", async () => {
  const fetchMock = mockFetch({
    error: [],
    result: { NANOUSDT: { c: ["0.9", "1"], h: ["0.95", "0.95"], l: ["0.85", "0.85"], v: ["1000", "2000"] } },
  });

  const coins = await fetchKraken("USD", ["XNO"]);

  expect(requestedUrl(fetchMock)).toContain("pair=NANOUSDT");
  expect(coins.XNO.name).toBe("Nano");
  expect(coins.XNO.price).toBe(0.9);
});
