import { Action, ActionPanel, Detail, getPreferenceValues, LaunchProps } from "@raycast/api";
import { useFetch } from "@raycast/utils";

const API = "https://api.internetdata.io";
const SITE = "https://internetdata.io";

type Answer = Record<string, unknown>;

export default function Command(props: LaunchProps<{ arguments: Arguments.Lookup }>) {
  const { apiKey } = getPreferenceValues<Preferences.Lookup>();
  const target = hostOf(props.arguments.target.trim());
  const { data, error, isLoading } = useFetch<Answer>(`${API}/${encodeURIComponent(target)}`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    parseResponse: parseAnswer,
  });
  const page = `${SITE}/${encodeURIComponent(target)}`;
  const json = data ? JSON.stringify(data, null, 2) : "";

  let markdown = `# ${target}\n\n`;
  if (error) {
    markdown += error.message;
  } else if (data) {
    if (data.is_bogon === true) {
      markdown += "A private or reserved address, which no network on the internet routes to.\n\n";
    }
    markdown += "```json\n" + json + "\n```";
  }
  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={data ? <Fields answer={data} /> : undefined}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open on InternetData" url={page} />
          {data ? <Action.CopyToClipboard title="Copy JSON" content={json} /> : null}
          <Action.CopyToClipboard title="Copy Link" content={page} />
        </ActionPanel>
      }
    />
  );
}

// Fields lists every value the answer carries, one level of nesting flattened ("Location Country"),
// so a field a plan gains or loses shows or goes without a release. An empty value gets no row.
function Fields(props: { answer: Answer }) {
  const rows: { title: string; text: string }[] = [];
  for (const [key, value] of Object.entries(props.answer)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [inner, innerValue] of Object.entries(value)) {
        if (!isEmpty(inner, innerValue)) {
          pushRow(rows, `${label(key)} ${label(inner)}`, innerValue);
        }
      }
    } else if (!isEmpty(key, value)) {
      pushRow(rows, label(key), value);
    }
  }
  return (
    <Detail.Metadata>
      {rows.map((row) => (
        <Detail.Metadata.Label key={row.title} title={row.title} text={row.text} />
      ))}
    </Detail.Metadata>
  );
}

// isEmpty is true of a field the answer has no value for: an empty string, or AS 0, which is no AS.
function isEmpty(key: string, value: unknown): boolean {
  return value === "" || (key === "asn" && value === 0);
}

function pushRow(rows: { title: string; text: string }[], title: string, value: unknown) {
  if (typeof value === "boolean") {
    rows.push({ title: title, text: value ? "Yes" : "No" });
  } else if (typeof value === "string" || typeof value === "number") {
    rows.push({ title: title, text: String(value) });
  } else if (Array.isArray(value) && value.length > 0) {
    rows.push({
      title: title,
      text: value.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", "),
    });
  }
}

// hostOf reads a pasted link as its host, so https://github.com/foo looks up github.com.
function hostOf(target: string): string {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
    return target;
  }
  try {
    return new URL(target).hostname.replace(/^\[(.*)\]$/, "$1");
  } catch {
    return target;
  }
}

// label turns an answer's key into a title: is_tor is "Tor", asn is "ASN", country_name is "Country Name".
function label(key: string): string {
  const words = key.replace(/^(is|has)_/, "").split("_");
  return words
    .map((w) =>
      ["ip", "asn", "rpki", "dns", "mx", "ns", "aaaa", "cname"].includes(w)
        ? w.toUpperCase()
        : w[0].toUpperCase() + w.slice(1),
    )
    .join(" ");
}

// parseAnswer reads the API's JSON, which is an object on success and {"error": "..."} on a refusal.
async function parseAnswer(response: Response): Promise<Answer> {
  const body: unknown = await response.json();
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new Error(`InternetData answered ${response.status} with no JSON object`);
  }
  if (!response.ok) {
    const message = (body as Answer).error;
    throw new Error(typeof message === "string" ? message : `InternetData answered ${response.status}`);
  }
  return body as Answer;
}
