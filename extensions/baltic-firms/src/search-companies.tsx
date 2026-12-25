import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  List,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  COUNTRY_NAMES,
  Company,
  Country,
  DEVELOPERS_URL,
  companyPageUrl,
  formatEur,
  getCompany,
  searchCompanies,
} from "./api";

type CountryFilter = Country | "all";

export default function Command() {
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [country, setCountry] = useState<CountryFilter>("all");

  // Searches run on Enter, not on every keystroke: the free API key has a monthly quota.
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (query: string, where: CountryFilter) => searchCompanies(query, where, 20),
    [submitted, country],
    { execute: submitted.trim().length >= 2, keepPreviousData: true },
  );

  const runSearch = () => {
    if (text !== submitted) {
      setSubmitted(text);
    } else if (text.trim().length >= 2) {
      // Same text again, e.g. after a failed search: the hook's arguments do not change, so rerun it.
      revalidate();
    }
  };
  const searchAction = (
    <Action
      title="Search Registers"
      icon={Icon.MagnifyingGlass}
      onAction={runSearch}
    />
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data?.data.length)}
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Company name, registration code or VAT code, then press Enter"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Country"
          value={country}
          onChange={(value) => setCountry(value as CountryFilter)}
        >
          <List.Dropdown.Item title="All Baltic Countries" value="all" />
          {(Object.keys(COUNTRY_NAMES) as Country[]).map((code) => (
            <List.Dropdown.Item
              key={code}
              title={COUNTRY_NAMES[code]}
              value={code}
            />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Search failed"
          description={error.message}
          actions={
            <ActionPanel>
              {searchAction}
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
              <Action.OpenInBrowser
                title="Get a Free API Key"
                url={DEVELOPERS_URL}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Building}
          title={
            submitted && !isLoading && text === submitted
              ? "No companies found"
              : "Search Baltic companies"
          }
          description="Type a company name, registration code or VAT code and press Enter."
          actions={<ActionPanel>{searchAction}</ActionPanel>}
        />
      )}
      {data?.data.map((company) => (
        <List.Item
          key={`${company.country}-${company.id}`}
          icon={company.status === "active" ? Icon.Building : Icon.XMarkCircle}
          title={company.name}
          accessories={[{ tag: company.country.toUpperCase() }]}
          detail={<CompanyDetail company={company} />}
          actions={
            <ActionPanel>
              {text !== submitted ? searchAction : null}
              <Action.Push
                title="Show Full Record"
                icon={Icon.Document}
                target={<CompanyRecord company={company} />}
              />
              <Action.OpenInBrowser
                title="Open on Baltic Firms"
                url={companyPageUrl(company)}
              />
              <Action.CopyToClipboard
                title="Copy Registration Code"
                content={company.id}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              {company.vat_codes?.[0] ? (
                <Action.CopyToClipboard
                  title="Copy VAT Code"
                  content={company.vat_codes[0]}
                />
              ) : null}
              {text === submitted ? searchAction : null}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function CompanyDetail({ company }: { company: Company }) {
  const f = company.financials ?? {};
  const L = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      metadata={
        <L>
          <L.Label title="Registration Code" text={company.id} />
          <L.Label title="Country" text={COUNTRY_NAMES[company.country]} />
          <L.TagList title="Status">
            <L.TagList.Item text={company.status_code || company.status} />
          </L.TagList>
          {company.legal_form_label ? (
            <L.Label title="Legal Form" text={company.legal_form_label} />
          ) : null}
          {company.founded ? (
            <L.Label title="Founded" text={company.founded} />
          ) : null}
          {company.inactive_date ? (
            <L.Label title="Closed" text={company.inactive_date} />
          ) : null}
          {company.address ? (
            <L.Label title="Address" text={company.address} />
          ) : null}
          {company.vat_codes?.length ? (
            <L.Label title="VAT" text={company.vat_codes.join(", ")} />
          ) : null}
          {company.industry ? (
            <L.Label
              title="Industry"
              text={`${company.primary_nace ? `${company.primary_nace} ` : ""}${company.industry}`}
            />
          ) : null}
          <L.Separator />
          {company.employees !== null && company.employees !== undefined ? (
            <L.Label
              title="Employees"
              text={`${company.employees}${company.employees_period ? ` (${company.employees_period})` : ""}`}
            />
          ) : null}
          {formatEur(f.revenue) ? (
            <L.Label
              title={`Revenue ${f.year ?? ""}`.trim()}
              text={formatEur(f.revenue)}
            />
          ) : null}
          {formatEur(f.profit) ? (
            <L.Label
              title={`Profit ${f.year ?? ""}`.trim()}
              text={formatEur(f.profit)}
            />
          ) : null}
          <L.Link
            title="Source"
            text="balticfirms.eu"
            target={companyPageUrl(company)}
          />
        </L>
      }
    />
  );
}

function CompanyRecord({ company }: { company: Company }) {
  const { data, isLoading, error } = usePromise(getCompany, [
    company.country,
    company.id,
  ]);
  const c = data ?? company;
  const f = c.financials ?? {};
  const rows: [string, string | undefined][] = [
    ["Registration code", c.id],
    ["Country", COUNTRY_NAMES[c.country]],
    ["Status", c.status_code || c.status],
    ["Legal form", c.legal_form_label ?? undefined],
    ["Founded", c.founded ?? undefined],
    ["Closed", c.inactive_date ?? undefined],
    ["Address", c.address ?? undefined],
    ["VAT codes", c.vat_codes?.join(", ") || undefined],
    ["LEI", c.lei ?? undefined],
    [
      "Industry",
      c.industry ? `${c.primary_nace ?? ""} ${c.industry}`.trim() : undefined,
    ],
    [
      "Employees",
      c.employees != null
        ? `${c.employees} (${c.employees_period ?? "latest"})`
        : undefined,
    ],
    [`Revenue ${f.year ?? ""}`.trim(), formatEur(f.revenue)],
    [`Profit ${f.year ?? ""}`.trim(), formatEur(f.profit)],
    ["Share capital", formatEur(c.share_capital?.amount_eur)],
    ["Websites", c.contacts?.websites?.join(", ") || undefined],
    ["Data changed on", c.data_changed_on ?? undefined],
  ];
  const table = rows
    .filter(([, value]) => value)
    .map(
      ([key, value]) => `| ${key} | ${String(value).replace(/\|/g, "\\|")} |`,
    )
    .join("\n");
  const markdown = `# ${c.name}\n\n${error ? `> ${error.message}\n\n` : ""}| | |\n|---|---|\n${table}\n\nSource: official registers of ${COUNTRY_NAMES[c.country]}, via [Baltic Firms](${companyPageUrl(c)}).`;
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={c.name}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open on Baltic Firms"
            url={companyPageUrl(c)}
          />
          <Action.CopyToClipboard
            title="Copy Registration Code"
            content={c.id}
          />
        </ActionPanel>
      }
    />
  );
}
