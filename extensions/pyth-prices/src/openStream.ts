import type { Channel } from "@pythnetwork/pyth-lazer-sdk";
import { PythLazerClient } from "@pythnetwork/pyth-lazer-sdk";
import { z } from "zod";
import { chartHistory } from "./history";
import type { Rate } from "./latestPrices";
import {
  latestPrices,
  POLL_MS,
  PricesSchema,
  priceProperties,
  scalePrice,
} from "./latestPrices";
import { PriceSeries } from "./priceSeries";
import { apiKey, PythHttpError } from "./pythFetch";
import type { Timeframe } from "./timeframe";
import type { Feed } from "./watchlistStore";

const channels: Channel[] = [
  "real_time",
  "fixed_rate@50ms",
  "fixed_rate@200ms",
  "fixed_rate@1000ms",
];

const QuoteSchema = z.object({
  exponent: z.int(),
  feedUpdateTimestamp: z.int().nonnegative().optional(),
  marketSession: z.string().optional(),
  price: z.string().regex(/^-?\d+$/),
  priceFeedId: z.int(),
});
const MessageSchema = z.discriminatedUnion("type", [
  z.object({
    subscriptionId: z.int(),
    type: z.enum(["subscribed", "subscribedWithInvalidFeedIdsIgnored"]),
  }),
  z.object({
    parsed: PricesSchema,
    subscriptionId: z.int(),
    type: z.literal("streamUpdated"),
  }),
]);

const connectionError =
  "Couldn’t connect. Check your key or network and retry.";

const accessError = "No feed access. Check your API key and watchlist.";
const limitError = "Request limit reached. Reconnect in a minute.";
export const upgradeError = "Upgrade to see live prices";

export function openStream(
  feeds: Feed[],
  timeframe: Timeframe,
  {
    createClient = PythLazerClient.create,
    history = chartHistory(timeframe, feeds),
    latest = latestPrices,
    pollInterval = POLL_MS,
  } = {},
) {
  const started = Date.now();
  const controller = new AbortController();
  const connecting = new AbortController();
  const ids = feeds.map((feed) => feed.pyth_lazer_id);
  const series = new Map(ids.map((id) => [id, new PriceSeries(timeframe)]));
  const requests = new Map<
    number,
    { channel: Channel; deadline: number; feedId: number }
  >();
  const accepted = new Map<
    number,
    { channel: Rate; closed?: boolean; subscriptionId?: number }
  >();
  const issues = new Map<number, string>();
  const unseeded = new Map<Rate, number[]>();
  let client: PythLazerClient | undefined;
  let lastSubscriptionId = 0;
  let error: string | undefined;
  let changed = true;
  let backfills = 0;
  let priced = false;
  let ready = false;
  let refusedAt: number | undefined;
  let polling = false;
  let throttled = 0;

  function stop() {
    controller.abort();
    client?.shutdown();
    client = undefined;
  }

  function fail(message: string) {
    error = message;
    changed = true;
    stop();
  }

  // The router holds a slot for every feed a subscription requests, even the ones it
  // ignores, so each feed gets its own subscription. A rejection then frees its slot.
  function subscribe(feedId: number, channel: Channel) {
    lastSubscriptionId++;
    requests.set(lastSubscriptionId, {
      channel,
      deadline: Date.now() + 10_000,
      feedId,
    });
    client?.subscribe({
      channel,
      deliveryFormat: "json",
      formats: [],
      ignoreInvalidFeeds: true,
      parsed: true,
      priceFeedIds: [feedId],
      properties: priceProperties,
      subscriptionId: lastSubscriptionId,
      type: "subscribe",
    });
  }

  function accept(subscriptionId: number) {
    const request = requests.get(subscriptionId);
    if (request) {
      const { channel, feedId } = request;
      requests.delete(subscriptionId);
      accepted.set(feedId, { channel, subscriptionId });
      backfill(feedId, channel);
    }
  }

  function backfill(feedId: number, channel: Rate) {
    changed = true;
    // Feeds are accepted one by one, but those on the same channel share a history request.
    const batch = unseeded.get(channel);
    if (batch) {
      batch.push(feedId);
    } else {
      backfills++;
      unseeded.set(channel, [feedId]);
      setTimeout(() => seed(channel), 50);
    }
  }

  function seed(channel: Rate) {
    const added = unseeded.get(channel) ?? [];
    unseeded.delete(channel);
    if (!controller.signal.aborted) {
      history(added, Date.now(), controller.signal)
        .then((ticks) => {
          for (const id of added) {
            series.get(id)?.backfill(ticks.filter((tick) => tick.id === id));
          }
        })
        // Live-only subscriptions still build the chart from incoming ticks.
        .catch(() => undefined)
        .finally(() => {
          backfills--;
          changed = true;
        });
    }
  }

  function reject(subscriptionId: number, message: string) {
    const request = requests.get(subscriptionId);
    if (request) {
      const { channel, feedId } = request;
      const slower = channels[channels.indexOf(channel) + 1];
      requests.delete(subscriptionId);
      client?.unsubscribe(subscriptionId);
      changed = true;
      if (!message.includes("No valid feeds")) {
        issues.set(
          feedId,
          message.includes("limit") ? "Feed limit" : "Unavailable",
        );
      } else if (slower) {
        subscribe(feedId, slower);
      }
      if (requests.size === 0 && accepted.size === 0) {
        const reasons = new Set(issues.values());
        if (reasons.has("Feed limit")) {
          fail("Feed limit reached. Try a shorter watchlist.");
        } else if (reasons.has("Unavailable")) {
          fail(connectionError);
        } else {
          fail(accessError);
        }
      }
    }
  }

  async function poll() {
    let delay = pollInterval;
    try {
      const { denied, prices } = await latest(ids, controller.signal);
      throttled = 0;
      for (const id of ids) {
        // The router leaves out readable feeds that have no price yet.
        if (!accepted.has(id) && !denied.includes(id)) {
          accepted.set(id, { channel: "polled" });
          backfill(id, "polled");
        }
      }
      if (accepted.size === 0) {
        fail(accessError);
      } else if (prices) {
        addPrices(prices);
      }
    } catch (failure) {
      const status =
        failure instanceof PythHttpError ? failure.status : undefined;
      if (status === 429) {
        throttled++;
        if (accepted.size > 0) {
          delay = pollInterval * 5;
          if (throttled > 4) {
            fail(limitError);
          }
        } else if (throttled > 2) {
          // A busy key regains a request every second, but a plan without live prices never does.
          fail(upgradeError);
        } else {
          delay = pollInterval / 2;
        }
      } else if (status === 400) {
        // The router's answer when the key can read none of the feeds.
        fail(accessError);
      } else if (accepted.size === 0 || status === 401 || status === 403) {
        fail(connectionError);
      }
    }
    if (!controller.signal.aborted) {
      setTimeout(() => {
        if (!controller.signal.aborted) {
          poll();
        }
      }, delay);
    }
  }

  function addPrices(
    { priceFeeds, timestampUs }: z.infer<typeof PricesSchema>,
    subscriptionId?: number,
  ) {
    for (const entry of priceFeeds) {
      const quote = QuoteSchema.safeParse(entry);
      const source = quote.success && accepted.get(quote.data.priceFeedId);
      if (quote.success && source && source.subscriptionId === subscriptionId) {
        const {
          priceFeedId,
          price,
          exponent,
          feedUpdateTimestamp,
          marketSession,
        } = quote.data;
        // A closed market keeps sending its last price with the time it was set.
        source.closed = marketSession === "closed";
        const value = scalePrice(price, exponent);
        if (Number.isFinite(value)) {
          series
            .get(priceFeedId)
            ?.add((feedUpdateTimestamp ?? timestampUs) / 1000, value);
          changed = true;
          priced = true;
        }
      }
    }
  }

  function handleMessage(value: unknown) {
    const result = MessageSchema.safeParse(value);
    if (result.success) {
      const message = result.data;
      switch (message.type) {
        case "subscribed":
        case "subscribedWithInvalidFeedIdsIgnored":
          accept(message.subscriptionId);
          break;
        case "streamUpdated":
          addPrices(message.parsed, message.subscriptionId);
          break;
      }
    }
  }

  createClient({
    abortSignal: AbortSignal.any([controller.signal, connecting.signal]),
    token: apiKey(),
    webSocketPoolConfig: {
      onWebSocketError({ message }) {
        // The router answers 429 when the plan has no connection left, or never had one. A
        // forbidden key may still read prices over REST, so only polling can rule it out.
        if (/server response: (401|403|429)$/.test(message)) {
          refusedAt ??= Date.now();
        }
      },
      onWebSocketPoolError(failure) {
        // The SDK turns subscriptionError messages into pool errors.
        const rejected = /^Error occurred for subscription ID (\d+):/.exec(
          failure.message,
        );
        if (rejected) {
          reject(Number(rejected[1]), failure.message);
        }
      },
    },
  })
    .then((created) => {
      if (controller.signal.aborted || polling) {
        created.shutdown();
      } else {
        client = created;
        client.addMessageListener((message) => {
          if (message.type === "json") {
            handleMessage(message.value);
          }
        });
        for (const id of ids) {
          subscribe(id, "real_time");
        }
      }
    })
    .catch(() => {
      if (!controller.signal.aborted && !polling) {
        fail(connectionError);
      }
    });

  function renderFrame(now: number) {
    if (!error && !client && !polling) {
      // Another of the client's sockets may still get through.
      if (refusedAt !== undefined && now >= refusedAt + 1000) {
        polling = true;
        connecting.abort();
        poll();
      } else if (now >= started + 10_000) {
        fail(connectionError);
      }
    }
    // A request past its deadline stays eligible for a late acknowledgement.
    const waiting = new Map(
      Array.from(requests.values(), ({ deadline, feedId }) => [
        feedId,
        now < deadline,
      ]),
    );
    const timedOut = Array.from(waiting.values()).includes(false);
    // Raycast saves the first card that isn't loading, so hold it until every feed is
    // answered, the backfill settles and a price arrives. Closed markets don't tick and
    // an answer can be late, so stop waiting for those.
    ready ||=
      error !== undefined ||
      timedOut ||
      (accepted.size > 0 &&
        backfills === 0 &&
        ((priced && requests.size === 0) || now >= started + 3000));
    const charts =
      !ready || error
        ? []
        : Array.from(series, ([id, history]) => ({
            channel: accepted.get(id)?.channel,
            closed: accepted.get(id)?.closed,
            id,
            issue: waiting.get(id) === false ? "Timed out" : issues.get(id),
            pending: waiting.get(id) ?? false,
            ...history.chart(now),
          }));
    return { charts, error, loading: !ready };
  }

  let frame: ReturnType<typeof renderFrame> | undefined;
  let lastRender = 0;
  function snapshot(now: number) {
    if (!frame || changed || now - lastRender >= 1000) {
      frame = renderFrame(now);
      lastRender = now;
      changed = false;
    }
    return frame;
  }

  return { snapshot, stop };
}
