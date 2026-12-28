import { Detail, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import * as cheerio from "cheerio";

export default function LookupDomain(props: LaunchProps<{ arguments: Arguments.LookupDomain }>) {
  const { domain } = props.arguments;
  const { isLoading, data } = usePromise(async () => {
    const responseLookup = await fetch("https://pk6.pknic.net.pk/pk5/lookup.PK", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ name: domain }),
    });

    if (responseLookup.status === 302) {
      if (responseLookup.headers.get("Location")?.includes("error.PK")) {
        const responseError = await fetch("https://pk6.pknic.net.pk/pk5/" + responseLookup.headers.get("Location"));
        const resultError = await responseError.text();
        const $ = cheerio.load(resultError);
        const error = $("p strong").first().parent().text().trim();
        throw new Error(error);
      }
    } else if (!responseLookup.ok) throw new Error(responseLookup.statusText);

    const resultLookup = await responseLookup.text();
    const $ = cheerio.load(resultLookup);

    const result: {
      domain: string | null;
      registered: boolean | null;
      status: string | null;
      createDate: string | null;
      expireDate: string | null;
      nameservers: string[];
    } = {
      domain: null,
      registered: null,
      status: null,
      createDate: null,
      expireDate: null,
      nameservers: [],
    };

    // Case 1: The domain isn't registered
    if ($("xpc_result_notfound").length || $('font:contains("Domain not found")').length) {
      result.registered = false;
      result.status = "Domain not found";
      // The <b> holds "<font>Domain not found:</font> domain.pk", so remove the <font> and keep the domain
      result.domain = $(".formbox b").first().clone().children().remove().end().text().trim() || null;
    }

    // Case 2: The domain is registered
    else if ($("xpc_domain_not_available").length || $("p.pkheading").length) {
      result.registered = true;
      result.status = $("#Tmain strong").first().text().trim() || "Domain is Registered";

      // Domain name: the <th><div> in the same row as the "Domain Name" label
      result.domain =
        $("td.box_c")
          .filter((i, el) => $(el).text().trim() === "Domain Name")
          .closest("tr")
          .find("th div")
          .text()
          .trim() ||
        $("p.pkheading").text().replace("The Domain record for", "").trim() ||
        null;

      // Dates: label is in div.style2, value is the last <td> in the same row
      $("div.style2").each((i, el) => {
        const label = $(el).text().trim().replace(/:$/, "").toLowerCase();
        const value = $(el).closest("tr").children("td").last().text().trim();
        if (!value) return;
        if (label === "create date") result.createDate = value;
        if (label === "expire date") result.expireDate = value;
      });

      // Nameservers: the rows after the "DNS Nameservers" header row
      $("td.box_c")
        .filter((i, el) => $(el).text().trim() === "DNS Nameservers")
        .closest("tr")
        .nextAll("tr")
        .each((i, tr) => {
          const ns = $(tr)
            .children("td")
            .last()
            .text()
            .replace(/\u00a0/g, " ")
            .trim();
          if (ns) result.nameservers.push(ns.toLowerCase());
        });
    }

    // Case 3: The page doesn't match either layout (an error page or a changed layout)
    else {
      result.status = "Unknown response";
      throw new Error(result.status);
    }
    return result;
  });

  return (
    <Detail
      isLoading={isLoading}
      markdown={
        `# ${domain} ${!data ? "🔄" : data.registered ? "🚫" : "✅"} \n\n --- \n\n` +
        (!data
          ? ""
          : `| - | - |
|---|---|
| Domain Name | ${data.domain} |
| Status | ${data.status} |
| Create Date | ${data.createDate || "N/A"} |
| Expire Date | ${data.expireDate || "N/A"} |
| DNS Nameservers | ${data.nameservers.join()}`)
      }
    />
  );
}
