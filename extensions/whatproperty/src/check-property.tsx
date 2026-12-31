import {
  Action,
  ActionPanel,
  Alert,
  BrowserExtension,
  Clipboard,
  confirmAlert,
  Detail,
  environment,
  Form,
  Icon,
  LaunchProps,
  List,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { callMemberTool, ORIGIN, type Json } from "./lib/api";
import { checkMarkdown, CheckMetadata } from "./lib/check-view";
import { ErrorDetail } from "./lib/errors";
import { arr, obj, str } from "./lib/format";

/** What run_check takes: a listing link, or an address with any facts the member gives. */
type Facts = {
  listingUrl?: string;
  postcode?: string;
  addressLine1?: string;
  askingPrice?: number;
  propertyType?: string;
  bedrooms?: number;
};

/** The facts a check stopped to ask for, and why. */
type Ask = { note: string; fields: ("askingPrice" | "propertyType" | "bedrooms")[]; suggested?: Facts };

const LISTING_HOSTS = /(^|\.)(rightmove\.co\.uk|zoopla\.co\.uk|onthemarket\.com)$/;
const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
const PROPERTY_TYPES = [
  { value: "terrace", title: "Terraced house" },
  { value: "semi", title: "Semi-detached house" },
  { value: "detached", title: "Detached house" },
  { value: "bungalow", title: "Bungalow" },
  { value: "flat", title: "Flat" },
];
/** Each wait answers within about 5 seconds; past this the member is sent to their checks. */
const WAIT_LIMIT_MS = 4 * 60 * 1000;

function asUrl(text: string | undefined): URL | null {
  const t = (text ?? "").trim();
  if (!/^https?:\/\//i.test(t)) return null;
  try {
    return new URL(t);
  } catch {
    return null;
  }
}

/** An address typed in place of a link: its postcode, and the rest as the first line. */
function asAddress(text: string): Facts | null {
  const match = POSTCODE.exec(text);
  if (!match) return null;
  const postcode = `${match[1]} ${match[2]}`.toUpperCase();
  const addressLine1 = text
    .replace(match[0], "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)[0];
  return addressLine1 ? { postcode, addressLine1 } : { postcode };
}

/** A listing open in the browser (with Raycast's browser extension), or a link on the clipboard. */
async function listingNearby(): Promise<string> {
  if (environment.canAccess(BrowserExtension)) {
    const tabs = await BrowserExtension.getTabs().catch(() => []);
    const active = tabs.find((t) => t.active && asUrl(t.url));
    if (active) return active.url;
  }
  const clip = asUrl(await Clipboard.readText().catch(() => undefined));
  return clip && LISTING_HOSTS.test(clip.hostname) ? clip.toString() : "";
}

function describe(facts: Facts): string {
  return facts.listingUrl ?? ([facts.addressLine1, facts.postcode].filter(Boolean).join(", ") || "this property");
}

/** The facts a stopped check already knew (needs_manual's `known`), as run_check takes them. */
function knownFacts(known: Json): Facts {
  const facts: Facts = {};
  if (str(known.postcode)) facts.postcode = str(known.postcode);
  if (str(known.addressLine1)) facts.addressLine1 = str(known.addressLine1);
  if (typeof known.askingPrice === "number") facts.askingPrice = known.askingPrice;
  return facts;
}

type Stage =
  | { kind: "asking" }
  | { kind: "cancelled" }
  | { kind: "running"; rows: string[]; seconds: number }
  | { kind: "done"; check: Json; repeat: boolean }
  | { kind: "needs"; facts: Facts; ask: Ask }
  | { kind: "choose"; matches: Facts[] }
  | { kind: "stopped"; message: string; finishOnSite: boolean }
  | { kind: "slow" }
  | { kind: "failed"; error: Error };

/** What a reply that stopped before a result asks of the member, in the extension's words. */
function stoppedStage(sc: Json, facts: Facts): Stage {
  const status = str(sc.status);
  const missing = arr(sc.missing).map(str);
  if (status === "listing_removed") {
    return {
      kind: "stopped",
      message: "This listing has been taken down, so the home is sold or withdrawn. No credit was used.",
      finishOnSite: false,
    };
  }
  if (status === "confirm_address") {
    const matches = arr(sc.matches)
      .map(obj)
      .map((m) => ({ ...facts, listingUrl: undefined, postcode: str(m.postcode), addressLine1: str(m.addressLine1) }));
    if (matches.length) return { kind: "choose", matches };
  }
  if (status === "confirm_facts") {
    const suggested = obj(sc.suggested);
    return {
      kind: "needs",
      facts,
      ask: {
        note: "The EPC register has no record of this home, so tell the check what it is. No credit has been used.",
        fields: missing.filter((m): m is "propertyType" | "bedrooms" => m === "propertyType" || m === "bedrooms"),
        suggested: {
          ...(str(suggested.propertyType) ? { propertyType: str(suggested.propertyType) } : {}),
          ...(typeof suggested.bedrooms === "number" ? { bedrooms: suggested.bedrooms } : {}),
        },
      },
    };
  }
  if (status === "needs_details" && missing.includes("askingPrice")) {
    return {
      kind: "needs",
      facts,
      ask: {
        note: "There are no recent sales of this home, or of homes like it nearby, to value it from. Give the asking price, or what you think it is worth. No credit has been used.",
        fields: ["askingPrice"],
      },
    };
  }
  if (status === "needs_manual") {
    const market = str(sc.marketStatus);
    const known = knownFacts(obj(sc.known));
    const marketWords =
      market === "under_offer" ? "under offer" : market === "sold_stc" ? "sold subject to contract" : "";
    return {
      kind: "needs",
      facts: known,
      ask: {
        note: marketWords
          ? `The listing says this home is ${marketWords}, so it was not checked and no credit was used. To check it anyway, check it by its address:`
          : "The listing does not give everything a check needs, so no credit was used. Check it by its address instead:",
        fields: missing.includes("askingPrice") || known.askingPrice == null ? ["askingPrice"] : [],
      },
    };
  }
  return {
    kind: "stopped",
    message: str(sc.message) || "The check stopped before a result. No credit was used.",
    finishOnSite: true,
  };
}

/**
 * Runs one check. `nested`: pushed from another view, so it may name itself; run straight from
 * the command with a link, it keeps Raycast's title.
 */
function CheckRunner({ facts, force = false, nested = false }: { facts: Facts; force?: boolean; nested?: boolean }) {
  const [stage, setStage] = useState<Stage>({ kind: "asking" });
  const started = useRef(false);
  // One key for the whole check, so running it again after a sign-in never takes a second credit.
  const key = useRef(`raycast-${randomUUID()}`).current;
  const { push } = useNavigation();
  const what = describe(facts);

  async function run(confirm: boolean) {
    if (confirm) {
      const ok = await confirmAlert({
        title: force ? "Check this property again?" : "Check this property?",
        message: `${what}\n\nA check uses 1 credit. A home you checked in the last 7 days comes back free.`,
        icon: Icon.House,
        primaryAction: { title: "Check · 1 Credit", style: Alert.ActionStyle.Default },
      });
      if (!ok) return setStage({ kind: "cancelled" });
    }
    setStage({ kind: "running", rows: [], seconds: 0 });
    const startedAt = Date.now();
    try {
      let args: Json = { ...facts, idempotencyKey: key, image: false, ...(force ? { force: true } : {}) };
      for (;;) {
        const sc = await callMemberTool("run_check", args);
        const status = str(sc.status);
        if (status === "running") {
          if (Date.now() - startedAt > WAIT_LIMIT_MS) return setStage({ kind: "slow" });
          const rows = Object.values(obj(sc.progress))
            .map((r) => str(obj(r).text))
            .filter(Boolean);
          setStage({ kind: "running", rows, seconds: Math.round((Date.now() - startedAt) / 1000) });
          args = { idempotencyKey: key, image: false };
          continue;
        }
        if (status === "created" || status === "already_checked") {
          return setStage({ kind: "done", check: sc, repeat: status === "already_checked" });
        }
        return setStage(stoppedStage(sc, facts));
      }
    } catch (error) {
      setStage({ kind: "failed", error: error as Error });
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run(true);
  }, []);

  if (stage.kind === "failed") return <ErrorDetail error={stage.error} onRetry={() => void run(false)} />;
  if (stage.kind === "needs") return <CheckForm facts={stage.facts} ask={stage.ask} />;
  if (stage.kind === "choose") {
    return (
      <List navigationTitle={nested ? "Which Home?" : undefined}>
        <List.Section title="No home at that postcode has that address. Did you mean one of these? No credit has been used.">
          {stage.matches.map((m) => (
            <List.Item
              key={`${m.addressLine1}-${m.postcode}`}
              icon={Icon.House}
              title={m.addressLine1 ?? ""}
              subtitle={m.postcode}
              actions={
                <ActionPanel>
                  <Action
                    title="Check This Home"
                    icon={Icon.House}
                    onAction={() => push(<CheckRunner facts={m} nested />)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      </List>
    );
  }
  if (stage.kind === "done") {
    const { check, repeat } = stage;
    const markdown = repeat
      ? `> You checked this home in the last 7 days, so this is that check and no credit was used.\n\n${checkMarkdown(check)}`
      : checkMarkdown(check);
    return (
      <Detail
        navigationTitle={nested ? str(check.address) || "Check" : undefined}
        markdown={markdown}
        metadata={<CheckMetadata check={check} />}
        actions={
          <ActionPanel>
            {str(check.url) ? <Action.OpenInBrowser title="Open Full Check" url={str(check.url)} /> : null}
            {repeat ? (
              <Action
                title="Check Again · 1 Credit"
                icon={Icon.ArrowClockwise}
                onAction={() => push(<CheckRunner facts={facts} force nested />)}
              />
            ) : null}
            {str(check.address) ? (
              <Action.CopyToClipboard
                title="Copy Address"
                content={[str(check.address), str(check.postcode)].filter(Boolean).join(", ")}
              />
            ) : null}
          </ActionPanel>
        }
      />
    );
  }
  if (stage.kind === "slow") {
    return (
      <Detail
        markdown={`# Still checking ${what}\n\nThis check is taking longer than usual. It carries on without you: find it in Search Checks in a few minutes. No second credit will be used.`}
      />
    );
  }
  if (stage.kind === "stopped" || stage.kind === "cancelled") {
    const message = stage.kind === "stopped" ? stage.message : "Not checked. No credit was used.";
    const onSite = stage.kind === "cancelled" || stage.finishOnSite;
    return (
      <Detail
        markdown={`# ${what}\n\n${message}`}
        actions={
          onSite ? (
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open New Check on What Property"
                url={
                  facts.listingUrl
                    ? `${ORIGIN}/new-check?url=${encodeURIComponent(facts.listingUrl)}&start=1`
                    : `${ORIGIN}/new-check`
                }
              />
            </ActionPanel>
          ) : undefined
        }
      />
    );
  }
  const rows = stage.kind === "running" ? stage.rows : [];
  const seconds = stage.kind === "running" ? stage.seconds : 0;
  return (
    <Detail
      isLoading={stage.kind === "running"}
      navigationTitle={nested ? "Checking" : undefined}
      markdown={
        stage.kind === "asking"
          ? `# ${what}`
          : [
              `# Checking ${what}`,
              seconds > 25
                ? `Still checking after ${seconds} seconds. Some listings take longer.`
                : "A check usually takes about 10 seconds.",
              rows.map((r) => `- ${r}`).join("\n"),
            ]
              .filter(Boolean)
              .join("\n\n")
      }
    />
  );
}

type FormValues = {
  listingUrl?: string;
  postcode: string;
  addressLine1: string;
  askingPrice: string;
  propertyType?: string;
  bedrooms?: string;
};

/**
 * A listing link, or the home's address. When a check stopped to ask for facts: the address and
 * what it asked for, filled with what it knew.
 */
function CheckForm({ facts = {}, ask }: { facts?: Facts; ask?: Ask }) {
  const { push } = useNavigation();
  const [error, setError] = useState<string | undefined>();
  const [priceError, setPriceError] = useState<string | undefined>();
  const asks = new Set(ask?.fields ?? []);
  const suggested = ask?.suggested ?? {};

  function submit(values: FormValues) {
    const url = values.listingUrl?.trim() ?? "";
    if (url) {
      if (asUrl(url)) return push(<CheckRunner facts={{ listingUrl: url }} nested />);
      // An address pasted in the link's place: check it by its address.
      const address = asAddress(url);
      if (!address?.addressLine1) return setError("Paste a link to one home for sale, or give its address below.");
      return push(<CheckRunner facts={address} nested />);
    }
    const postcode = values.postcode.trim().toUpperCase();
    const addressLine1 = values.addressLine1.trim();
    if (!postcode || !addressLine1) {
      return setError(
        ask ? "Give the postcode and first line." : "Give a listing link, or the postcode and first line.",
      );
    }
    const price = Number(values.askingPrice.replace(/[£,\s]/g, ""));
    if (asks.has("askingPrice") && !(price > 0)) return setPriceError("Give an asking price, or what it is worth.");
    const bedrooms = Number(values.bedrooms ?? "");
    // Type and bedrooms an earlier answer gave carry on when this form does not ask for them again.
    const kept: Facts = {
      ...(facts.propertyType ? { propertyType: facts.propertyType } : {}),
      ...(facts.bedrooms != null ? { bedrooms: facts.bedrooms } : {}),
    };
    push(
      <CheckRunner
        facts={{
          ...kept,
          postcode,
          addressLine1,
          ...(Number.isFinite(price) && price > 0 ? { askingPrice: Math.round(price) } : {}),
          ...(values.propertyType ? { propertyType: values.propertyType } : {}),
          ...(values.bedrooms && Number.isInteger(bedrooms) && bedrooms >= 0 ? { bedrooms } : {}),
        }}
        nested
      />,
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check Property" icon={Icon.House} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {ask ? (
        <Form.Description text={ask.note} />
      ) : (
        <>
          <Form.Description text="Score a UK home for sale against five investment strategies. A check uses 1 credit." />
          <Form.TextField
            id="listingUrl"
            title="Listing Link"
            placeholder="Rightmove, Zoopla, OnTheMarket or an agent's page"
            defaultValue={facts.listingUrl}
            error={error}
            onChange={() => setError(undefined)}
          />
          <Form.Separator />
          <Form.Description text="Or check it by its address" />
        </>
      )}
      <Form.TextField
        id="postcode"
        title="Postcode"
        placeholder="NE11 0HD"
        defaultValue={facts.postcode}
        onChange={() => setError(undefined)}
      />
      <Form.TextField
        id="addressLine1"
        title="First Line"
        placeholder="3 Ladypark"
        defaultValue={facts.addressLine1}
        error={ask ? error : undefined}
        onChange={() => setError(undefined)}
      />
      <Form.TextField
        id="askingPrice"
        title="Asking Price"
        placeholder={asks.has("askingPrice") ? "In pounds" : "Optional, in pounds"}
        defaultValue={facts.askingPrice ? String(facts.askingPrice) : undefined}
        error={priceError}
        onChange={() => setPriceError(undefined)}
      />
      {asks.has("propertyType") ? (
        <Form.Dropdown
          id="propertyType"
          title="Type"
          defaultValue={facts.propertyType ?? suggested.propertyType ?? "terrace"}
        >
          {PROPERTY_TYPES.map((t) => (
            <Form.Dropdown.Item key={t.value} value={t.value} title={t.title} />
          ))}
        </Form.Dropdown>
      ) : null}
      {asks.has("bedrooms") ? (
        <Form.TextField
          id="bedrooms"
          title="Bedrooms"
          placeholder="3"
          defaultValue={
            facts.bedrooms != null
              ? String(facts.bedrooms)
              : suggested.bedrooms != null
                ? String(suggested.bedrooms)
                : undefined
          }
        />
      ) : null}
    </Form>
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.CheckProperty }>) {
  const given = props.arguments.listing?.trim() ?? "";
  const { data: nearby, isLoading } = usePromise(listingNearby, [], { execute: !given });

  if (given && asUrl(given)) return <CheckRunner facts={{ listingUrl: given }} />;
  if (given) return <CheckForm facts={asAddress(given) ?? {}} />;
  if (isLoading || nearby === undefined) return <Form isLoading />;
  return <CheckForm facts={{ listingUrl: nearby || undefined }} />;
}
