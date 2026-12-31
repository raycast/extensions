import { Action, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { api } from "../lib/api";
import { links } from "../lib/links";
import type { Query } from "../lib/query";
import { addressRows, asnRows, domainRows, reservedRange, subnetRows } from "../lib/rows";
import { Failure } from "../lib/ui";
import { GradeReport } from "./grade-report";
import { Rows } from "./rows";

/** Errors show in the list, so usePromise's own toast would say the same thing twice. */
const quiet = { onError: () => {} };

/** `title` is for a pushed view. A command's own first view already shows the command's name. */
export function LookupResult({ query, title }: { query: Query; title?: string }) {
  switch (query.kind) {
    case "ip":
      return reservedRange(query.value) ? (
        <SubnetResult title={title} text={query.value} />
      ) : (
        <AddressResult title={title} ip={query.value} />
      );
    case "cidr":
      return <SubnetResult title={title} text={query.value} />;
    case "asn":
      return <AsnResult title={title} asn={query.value} />;
    case "domain":
      return <DomainResult title={title} domain={query.value} />;
  }
}

function AddressResult({ ip, title }: { ip: string; title?: string }) {
  const { data, error, isLoading, revalidate } = usePromise(api.ip, [ip], quiet);
  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder="Filter details">
      {error && !isLoading ? (
        <Failure error={error} retry={revalidate} />
      ) : (
        data && <Rows rows={addressRows(data)} url={links.ip(data.ip)} json={data} reload={revalidate} />
      )}
    </List>
  );
}

/** Worked out on this computer: no request. */
function SubnetResult({ text, title }: { text: string; title?: string }) {
  const rows = subnetRows(text);
  // A single private address: say what it is, not the maths of a range of one.
  const single = !text.includes("/");
  const shown = single
    ? [
        { id: "ip", label: "IP address", value: text },
        { id: "kind", label: "Kind", value: reservedRange(text) ?? "Public" },
      ]
    : rows;
  return (
    <List navigationTitle={title} searchBarPlaceholder="Filter details">
      <Rows rows={shown} url={links.subnet(text)} />
    </List>
  );
}

function AsnResult({ asn, title }: { asn: string; title?: string }) {
  const { data, error, isLoading, revalidate } = usePromise(api.asn, [asn], quiet);
  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder="Filter details">
      {error && !isLoading ? (
        <Failure error={error} retry={revalidate} />
      ) : (
        data && <Rows rows={asnRows(asn, data)} url={links.asn(asn)} json={data} reload={revalidate} />
      )}
    </List>
  );
}

function DomainResult({ domain, title }: { domain: string; title?: string }) {
  const { data, error, isLoading, revalidate } = usePromise(api.domain, [domain], quiet);
  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder="Filter details">
      {error && !isLoading ? (
        <Failure error={error} retry={revalidate} />
      ) : (
        data && (
          <Rows
            rows={domainRows(domain, data)}
            url={links.dns(domain)}
            json={data}
            reload={revalidate}
            extra={
              <Action.Push
                title="Grade Domain"
                icon={Icon.CheckCircle}
                shortcut={{ modifiers: ["cmd"], key: "g" }}
                target={<GradeReport domain={domain} title={domain} />}
              />
            }
          />
        )
      )}
    </List>
  );
}
