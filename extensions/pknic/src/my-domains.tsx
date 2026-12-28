import { Action, ActionPanel, getPreferenceValues, List } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import * as cheerio from "cheerio";

export default function MyDomains() {
  const { username, password } = getPreferenceValues<Preferences>();

  const { isLoading, data: domains } = useCachedPromise(
    async () => {
      const responseLogin = await fetch("https://pk6.pknic.net.pk/pk5/login2.PK", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ user: username, pwd: password, Submit: "     Login     " }),
        redirect: "manual",
      });

      if (responseLogin.status === 302) {
        if (responseLogin.headers.get("Location")?.includes("error.PK")) {
          const responseError = await fetch("https://pk6.pknic.net.pk/pk5/" + responseLogin.headers.get("Location"));
          const resultError = await responseError.text();
          const $ = cheerio.load(resultError);
          const error = $("p strong").first().parent().text().trim();
          throw new Error(error);
        }
      } else if (!responseLogin.ok) throw new Error(responseLogin.statusText);

      const Cookie = responseLogin.headers
        .getSetCookie()
        .slice(-3)
        .map((c) => c.split(";")[0])
        .join("; ");
      const responseDomains = await fetch("https://pk6.pknic.net.pk/pk5/userDomains.PK", {
        headers: {
          Cookie,
        },
        redirect: "manual",
      });
      if (responseDomains.status === 302) throw new Error(responseDomains.statusText);
      if (!responseDomains.ok) throw new Error(responseDomains.statusText);
      const resultDomains = await responseDomains.text();
      const $ = cheerio.load(resultDomains);
      const rows = $('#domainslist tr[id^="row_"]')
        .map((i, el) => {
          const $row = $(el);
          const cells = $row.children("td");
          const link = $row.find(".domain a");

          const nsRaw = $(cells[5]).text().trim(); // e.g. "{123456} ns1.example.com | ns2.example.com"
          const idMatch = nsRaw.match(/\{(\d+)\}/);

          return {
            seq: link.attr("href")?.split("?seq=").at(-1),
            domain: link.text().trim(),
            registrant: $(cells[2]).text().trim(),
            created: $(cells[3]).text().trim(),
            expiry: $(cells[4]).text().trim(),
            nameserverId: idMatch ? idMatch[1] : null,
            nameservers: nsRaw
              .replace(/\{\d+\}/, "")
              .split("|")
              .map((ns) => ns.trim())
              .filter(Boolean),
            detailsUrl: link.attr("href"),
          };
        })
        .get();
      return rows;
    },
    [],
    {
      initialData: [],
    },
  );

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Search domain">
      {domains.map((domain) => (
        <List.Item
          key={domain.seq}
          icon={getFavicon(domain.domain)}
          title={domain.domain}
          detail={
            <List.Item.Detail
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Registrant" text={domain.registrant} />
                  <List.Item.Detail.Metadata.Label title="Created" text={domain.created} />
                  <List.Item.Detail.Metadata.Label title="Expiry" text={domain.expiry} />
                  <List.Item.Detail.Metadata.TagList title="Nameservers">
                    {domain.nameservers.map((ns) => (
                      <List.Item.Detail.Metadata.TagList.Item key={ns} text={ns} />
                    ))}
                  </List.Item.Detail.Metadata.TagList>
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action.OpenInBrowser icon={getFavicon(`https://${domain.domain}`)} url={`https://${domain.domain}`} />
              <Action.OpenInBrowser
                icon="extension_icon.png"
                title="Open in PKNIC"
                url={`https://pk6.pknic.net.pk/pk5/displayDomain.PK?seq=${domain.seq}`}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
